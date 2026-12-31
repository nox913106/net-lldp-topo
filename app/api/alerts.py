"""
Alerts API endpoints
"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, select
from typing import List, Optional
from datetime import datetime, timedelta
from pydantic import BaseModel, Field

from app.db.database import get_db
from app.models.alert import Alert, AlertHistory
from app.models.device import Device
from app.core.clock import utcnow

router = APIRouter()


class AlertResponse(BaseModel):
    id: int
    device_id: Optional[int]
    link_id: Optional[int]
    raw_link_id: Optional[int] = None   # the individual cable, for link_down
    alert_type: str
    severity: str
    message: Optional[str]
    current_value: Optional[float]
    threshold_value: Optional[float]
    is_active: bool
    triggered_at: datetime
    recovered_at: Optional[datetime]
    acknowledged_at: Optional[datetime]
    acknowledged_by: Optional[str]
    acknowledge_reason: Optional[str] = None
    is_suppressed: Optional[bool] = None
    suppress_until: Optional[datetime] = None
    details: Optional[dict] = None  # Contains is_root_cause, is_suppressed, etc.
    # The device the alert is about, for display. An alert stores only the
    # id, and the pages were reading alert.hostname, which was never sent.
    hostname: Optional[str] = None
    ip_address: Optional[str] = None

    class Config:
        from_attributes = True


async def _with_devices(db: AsyncSession, alerts) -> List[AlertResponse]:
    """Alerts as responses, each carrying its device's name and address"""
    device_ids = {a.device_id for a in alerts if a.device_id is not None}
    names = {}
    if device_ids:
        rows = await db.execute(
            select(Device.id, Device.hostname, Device.ip_address)
            .where(Device.id.in_(device_ids))
        )
        names = {row.id: (row.hostname, row.ip_address) for row in rows}

    responses = []
    for alert in alerts:
        response = AlertResponse.model_validate(alert)
        response.hostname, response.ip_address = names.get(alert.device_id, (None, None))
        response.is_suppressed = alert.quiet
        responses.append(response)
    return responses


class AlertListResponse(BaseModel):
    alerts: List[AlertResponse]
    total: int


class AcknowledgeRequest(BaseModel):
    # Ignored when the request is from a logged-in user (always, behind the
    # login): who acknowledged is who is logged in, not what the form says.
    acknowledged_by: str = ""
    reason: Optional[str] = None
    suppress_value: Optional[int] = None  # Duration value (e.g., 30)
    suppress_unit: Optional[str] = None  # 'minutes', 'hours', 'days', or 'until_resolved'


class AcknowledgeManyRequest(AcknowledgeRequest):
    ids: List[int] = Field(min_length=1, max_length=5000)


class UnsuppressRequest(BaseModel):
    unsuppressed_by: str = ""


class EditHistoryRequest(BaseModel):
    reason: str


class DeleteHistoryRequest(BaseModel):
    deleted_by: str = ""                # as above: who is logged in
    delete_reason: str
    restore_notifications: bool = False  # Whether to restore notifications after delete


@router.get("", response_model=AlertListResponse)
async def list_alerts(
    skip: int = 0,
    limit: int = 100,
    is_active: Optional[bool] = None,
    severity: Optional[str] = None,
    device_id: Optional[int] = None,
    recovered_hours: Optional[int] = Query(None, ge=1, le=24 * 366, description="Only alerts that ended within so many hours"),
    db: AsyncSession = Depends(get_db)
):
    """List all alerts with optional filtering"""
    filters = []
    if is_active is not None:
        filters.append(Alert.is_active == is_active)
    if severity:
        filters.append(Alert.severity == severity)
    if device_id is not None:
        # The device panel on the map asks for one device's alerts. This
        # parameter did not exist, an unknown query parameter is ignored,
        # and so every device's panel listed the whole fleet's alerts.
        filters.append(Alert.device_id == device_id)
    if recovered_hours is not None:
        filters.append(Alert.recovered_at >= utcnow() - timedelta(hours=recovered_hours))

    query = (
        select(Alert).where(*filters)
        .order_by(Alert.triggered_at.desc(), Alert.id.desc())
        .offset(max(skip, 0)).limit(limit if limit > 0 else None)
    )
    alerts = (await db.execute(query)).scalars().all()

    total = (await db.execute(
        select(func.count(Alert.id)).where(*filters)
    )).scalar()

    return AlertListResponse(alerts=await _with_devices(db, alerts), total=total)


@router.get("/active", response_model=AlertListResponse)
async def list_active_alerts(
    db: AsyncSession = Depends(get_db)
):
    """List all active alerts"""
    query = (
        select(Alert).where(Alert.is_active == True)
        .order_by(Alert.triggered_at.desc(), Alert.id.desc())
    )
    alerts = (await db.execute(query)).scalars().all()

    return AlertListResponse(alerts=await _with_devices(db, alerts), total=len(alerts))


@router.get("/{alert_id}", response_model=AlertResponse)
async def get_alert(
    alert_id: int,
    db: AsyncSession = Depends(get_db)
):
    """Get a specific alert"""
    result = await db.execute(
        select(Alert).where(Alert.id == alert_id)
    )
    alert = result.scalar_one_or_none()
    
    if not alert:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Alert with id {alert_id} not found"
        )

    return (await _with_devices(db, [alert]))[0]


def _by(http: Request, said: str) -> str:
    """Who did it: the account that is logged in, and without a login what the request says"""
    user = getattr(http.state, "user", None)
    return user.label if user is not None else said


UNITS = {"minutes", "hours", "days"}


def _acknowledge(db: AsyncSession, alert: Alert, request: AcknowledgeRequest, by: str) -> None:
    now = utcnow()
    alert.acknowledged_at = now
    alert.acknowledged_by = by
    alert.acknowledge_reason = request.reason

    # Calculate suppress_until based on unit
    said = None
    if request.suppress_unit == "until_resolved":
        alert.is_suppressed = True
        alert.suppress_until = None  # null means until resolved
        said = "until_resolved"
    elif request.suppress_value and request.suppress_unit in UNITS:
        alert.is_suppressed = True
        alert.suppress_until = now + timedelta(**{request.suppress_unit: request.suppress_value})
        said = f"{request.suppress_value} {request.suppress_unit}"

    db.add(AlertHistory(
        alert_id=alert.id,
        event_type="acknowledged",
        details={
            "acknowledged_by": by,
            "reason": request.reason,
            "suppress_duration": said,
            "suppress_until": alert.suppress_until.isoformat() if alert.suppress_until else None
        }
    ))


@router.post("/acknowledge")
async def acknowledge_alerts(
    request: AcknowledgeManyRequest,
    http: Request,
    db: AsyncSession = Depends(get_db)
):
    """
    Acknowledge several alerts at once, all of them or none.

    One that ended or that somebody else acknowledged in the meantime stays
    as it is: the reason was written for what was open on the screen.
    """
    by = _by(http, request.acknowledged_by)
    if not by:
        raise HTTPException(status_code=422, detail="acknowledged_by is required")
    done = 0
    ids = sorted(set(request.ids))
    for start in range(0, len(ids), 500):       # SQLite takes a limited number of values in one statement
        for alert in (await db.execute(
            select(Alert).where(Alert.id.in_(ids[start:start + 500]),
                                Alert.is_active == True, Alert.acknowledged_at.is_(None))
        )).scalars():
            _acknowledge(db, alert, request, by)
            done += 1
    await db.commit()
    return {"status": "acknowledged", "acknowledged": done}


@router.post("/{alert_id}/acknowledge")
async def acknowledge_alert(
    alert_id: int,
    request: AcknowledgeRequest,
    http: Request,
    db: AsyncSession = Depends(get_db)
):
    """Acknowledge an alert and optionally suppress notifications"""
    by = _by(http, request.acknowledged_by)
    if not by:
        raise HTTPException(status_code=422, detail="acknowledged_by is required")

    result = await db.execute(
        select(Alert).where(Alert.id == alert_id)
    )
    alert = result.scalar_one_or_none()

    if not alert:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Alert with id {alert_id} not found"
        )

    _acknowledge(db, alert, request, by)
    await db.commit()

    return {
        "status": "acknowledged",
        "alert_id": alert_id,
        "is_suppressed": alert.is_suppressed,
        "suppress_until": alert.suppress_until.isoformat() if alert.suppress_until else "until_resolved" if alert.is_suppressed else None
    }


@router.get("/{alert_id}/history")
async def get_alert_history(
    alert_id: int,
    db: AsyncSession = Depends(get_db)
):
    """Get alert history (acknowledgment records)"""
    # Verify alert exists
    result = await db.execute(
        select(Alert).where(Alert.id == alert_id)
    )
    alert = result.scalar_one_or_none()
    
    if not alert:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Alert with id {alert_id} not found"
        )
    
    # Get history records
    result = await db.execute(
        select(AlertHistory).where(AlertHistory.alert_id == alert_id).order_by(AlertHistory.event_time.desc())
    )
    history = result.scalars().all()
    
    return {
        "alert_id": alert_id,
        "is_suppressed": alert.quiet,
        "suppress_until": alert.suppress_until.isoformat() if alert.suppress_until else None,
        "history": [
            {
                "id": h.id,
                "event_type": h.event_type,
                "event_time": h.event_time.isoformat() if h.event_time else None,
                "acknowledged_by": (h.details.get("acknowledged_by") or h.details.get("unsuppressed_by")) if h.details else None,
                "reason": h.details.get("reason") if h.details else None,
                "suppress_duration": h.details.get("suppress_duration") if h.details else None,
                "is_deleted": h.is_deleted,
                "deleted_at": h.deleted_at.isoformat() if h.deleted_at else None,
                "deleted_by": h.deleted_by,
                "delete_reason": h.delete_reason
            }
            for h in history
        ]
    }


@router.post("/{alert_id}/unsuppress")
async def unsuppress_alert(
    alert_id: int,
    request: UnsuppressRequest,
    http: Request,
    db: AsyncSession = Depends(get_db)
):
    """Cancel suppression and restore notifications"""
    result = await db.execute(
        select(Alert).where(Alert.id == alert_id)
    )
    alert = result.scalar_one_or_none()
    
    if not alert:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Alert with id {alert_id} not found"
        )
    
    alert.is_suppressed = False
    alert.suppress_until = None
    
    # Add to history
    history = AlertHistory(
        alert_id=alert_id,
        event_type="unsuppressed",
        details={"unsuppressed_by": _by(http, request.unsuppressed_by)}
    )
    db.add(history)
    
    await db.commit()
    
    return {"status": "unsuppressed", "alert_id": alert_id}


@router.put("/{alert_id}/history/{history_id}")
async def edit_history_reason(
    alert_id: int,
    history_id: int,
    request: EditHistoryRequest,
    db: AsyncSession = Depends(get_db)
):
    """Edit a history record's reason"""
    result = await db.execute(
        select(AlertHistory).where(
            AlertHistory.id == history_id,
            AlertHistory.alert_id == alert_id
        )
    )
    history = result.scalar_one_or_none()
    
    if not history:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"History record with id {history_id} not found"
        )
    
    if history.is_deleted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot edit a deleted record"
        )
    
    # Update details
    if history.details:
        history.details = {**history.details, "reason": request.reason}
    else:
        history.details = {"reason": request.reason}
    
    await db.commit()
    
    return {"status": "updated", "history_id": history_id}


@router.delete("/{alert_id}/history/{history_id}")
async def delete_history_reason(
    alert_id: int,
    history_id: int,
    request: DeleteHistoryRequest,
    http: Request,
    db: AsyncSession = Depends(get_db)
):
    """Soft delete a history record"""
    result = await db.execute(
        select(AlertHistory).where(
            AlertHistory.id == history_id,
            AlertHistory.alert_id == alert_id
        )
    )
    history = result.scalar_one_or_none()
    
    if not history:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"History record with id {history_id} not found"
        )
    
    # Soft delete
    history.is_deleted = True
    history.deleted_at = utcnow()
    history.deleted_by = _by(http, request.deleted_by)
    history.delete_reason = request.delete_reason
    
    # Optionally restore notifications
    if request.restore_notifications:
        result = await db.execute(
            select(Alert).where(Alert.id == alert_id)
        )
        alert = result.scalar_one_or_none()
        if alert:
            alert.is_suppressed = False
            alert.suppress_until = None
    
    await db.commit()
    
    return {
        "status": "deleted",
        "history_id": history_id,
        "notifications_restored": request.restore_notifications
    }
