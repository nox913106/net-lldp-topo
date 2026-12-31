"""
Dealing with alerts: acknowledging one or many, pausing what is said about
one, and who is written down as having done it.
"""
import asyncio
from datetime import timedelta

import pytest
from sqlalchemy import select

import app.main as main_module
from app.core.alert_engine import AlertEngine, AlertEvent, AlertSeverity, AlertType
from app.core.clock import utcnow
from app.db.database import async_session_maker
from app.models.admin import AuditLog, NotificationEvent
from app.models.alert import Alert, AlertHistory
from app.models.device import Device
from tests.conftest import authed_client

pytestmark = pytest.mark.usefixtures("clean_db")


def run(coro):
    return asyncio.run(coro)


async def make(*alerts):
    """A device with these alerts; their ids"""
    async with async_session_maker() as db:
        device = Device(hostname="sw-1", ip_address="10.1.1.1", status="offline")
        db.add(device)
        await db.flush()
        rows = [Alert(**{"device_id": device.id, "alert_type": "device_offline", "severity": "critical", "message": "x", **a}) for a in alerts]
        db.add_all(rows)
        await db.commit()
        return device.id, [r.id for r in rows]


async def rows(model):
    async with async_session_maker() as db:
        return (await db.execute(select(model).order_by(model.id))).scalars().all()


def test_several_at_once_get_the_reason_and_the_pause_and_only_the_open_ones():
    async def check():
        now = utcnow()
        _, ids = await make({}, {"alert_type": "cpu_high"}, {"is_active": False, "recovered_at": now},
                            {"acknowledged_at": now, "acknowledged_by": "somebody", "acknowledge_reason": "before"})
        async with authed_client(main_module.app, "operator") as c:
            answer = await c.post("/api/v1/alerts/acknowledge", json={
                "ids": [*ids, ids[0], 99999], "reason": "power is off", "suppress_value": 2, "suppress_unit": "hours", "acknowledged_by": "not me"})
            name = c.username
        return answer, name, await rows(Alert), await rows(AlertHistory), await rows(AuditLog)
    answer, name, alerts, history, audit = run(check())
    assert answer.status_code == 200 and answer.json()["acknowledged"] == 2
    assert [a.acknowledge_reason for a in alerts] == ["power is off", "power is off", None, "before"]
    assert [a.acknowledged_by for a in alerts] == [name, name, None, "somebody"]
    assert alerts[0].suppress_until - alerts[0].acknowledged_at == timedelta(hours=2)
    assert [(h.alert_id, h.event_type, h.details["reason"]) for h in history] == [(alerts[0].id, "acknowledged", "power is off"), (alerts[1].id, "acknowledged", "power is off")]
    assert "alert.acknowledge" in [a.action for a in audit]


def test_more_alerts_than_one_statement_takes():
    async def check():
        _, ids = await make(*[{} for _ in range(1200)])
        async with authed_client(main_module.app, "operator") as c:
            return (await c.post("/api/v1/alerts/acknowledge", json={"ids": ids, "reason": "r"})).json()
    assert run(check())["acknowledged"] == 1200


def test_a_viewer_acknowledges_nothing():
    async def check():
        _, ids = await make({})
        async with authed_client(main_module.app, "viewer") as c:
            return (await c.post("/api/v1/alerts/acknowledge", json={"ids": ids, "reason": "r"})).status_code, (await rows(Alert))[0].acknowledged_at
    assert run(check()) == (403, None)


def test_a_note_is_taken_back_by_who_is_logged_in_not_by_whom_the_request_names():
    async def check():
        _, [alert] = await make({})
        async with authed_client(main_module.app, "operator") as c:
            await c.post(f"/api/v1/alerts/{alert}/acknowledge", json={"reason": "r"})
            [note] = await rows(AlertHistory)
            await c.request("DELETE", f"/api/v1/alerts/{alert}/history/{note.id}", json={"delete_reason": "wrong", "deleted_by": "admin"})
            await c.post(f"/api/v1/alerts/{alert}/unsuppress", json={})
            return c.username, (await c.get(f"/api/v1/alerts/{alert}/history")).json()["history"]
    name, history = run(check())
    assert {h["event_type"]: (h["acknowledged_by"], h["deleted_by"]) for h in history} == {"acknowledged": (name, name), "unsuppressed": (name, None)}


@pytest.mark.parametrize("until, told", [(timedelta(minutes=-1), True), (timedelta(minutes=30), False), (None, False)],
                         ids=["the pause is over", "still paused", "until it is resolved"])
def test_a_pause_ends_when_it_was_said_to_end(until, told):
    async def check():
        device, [alert] = await make({"is_suppressed": True, "suppress_until": until and utcnow() + until})
        async with authed_client(main_module.app, "viewer") as c:
            shown = (await c.get(f"/api/v1/alerts/{alert}")).json()["is_suppressed"]
        async with async_session_maker() as db:
            await AlertEngine(db)._resolve_alert(AlertEvent(
                alert_type=AlertType.DEVICE_ONLINE, severity=AlertSeverity.INFO, device_id=device, message="back"))
            await db.commit()
        return shown, [e.kind for e in await rows(NotificationEvent)]
    shown, events = run(check())
    assert shown is not told
    assert events == (["alert_resolved"] if told else [])


def test_what_ended_lately_can_be_counted_whatever_else_there_is():
    async def check():
        now = utcnow()
        await make({}, *[{"is_active": False, "recovered_at": now - timedelta(hours=h)} for h in (1, 23, 25)])
        async with authed_client(main_module.app, "viewer") as c:
            return (await c.get("/api/v1/alerts?is_active=false&recovered_hours=24&limit=1")).json()["total"]
    assert run(check()) == 2
