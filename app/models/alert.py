"""
Alert and AlertProfile models
"""
from sqlalchemy import Column, Integer, String, Float, Boolean, ForeignKey, Text, JSON
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.database import Base
from app.core.clock import utcnow
from app.db.types import UTCDateTime


class AlertProfile(Base):
    """Alert threshold profile"""
    __tablename__ = "alert_profiles"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    description = Column(Text)
    
    # Thresholds as JSONB
    # {link_utilization: {warning, critical, recovery_buffer}, cpu: {...}, ...}
    thresholds = Column(JSON, nullable=False)  # Changed to JSON for SQLite compat
    
    is_default = Column(Boolean, default=False)
    created_at = Column(UTCDateTime, server_default=func.now())
    updated_at = Column(UTCDateTime, server_default=func.now(), onupdate=func.now())
    
    # Relationships
    devices = relationship("Device", back_populates="alert_profile")
    
    def __repr__(self):
        return f"<AlertProfile(id={self.id}, name='{self.name}')>"


class Alert(Base):
    """Active and historical alerts"""
    __tablename__ = "alerts"
    
    id = Column(Integer, primary_key=True, index=True)
    device_id = Column(Integer, ForeignKey("devices.id", ondelete="CASCADE"))
    link_id = Column(Integer, ForeignKey("merged_links.id", ondelete="CASCADE"))

    # The individual cable an alert is about, when it is about one. A merged
    # link aggregates several cables between the same pair of devices, so
    # link_id cannot say which one went down - and a device with two dead
    # ports needs two alerts, not one.
    #
    # On a database that predates this column the in-place upgrade adds the
    # column but not its foreign key (app/db/database.py), so deleting a cable
    # there leaves the alert behind instead of cascading. AlertEngine resolves
    # those on the next check cycle rather than relying on the constraint.
    raw_link_id = Column(
        Integer, ForeignKey("raw_links.id", ondelete="CASCADE"), index=True
    )
    
    alert_type = Column(String(50), nullable=False)  # device_offline, link_high_utilization, cpu_high, etc.
    severity = Column(String(20), nullable=False)  # warning, critical, info
    message = Column(Text)
    
    current_value = Column(Float)
    threshold_value = Column(Float)
    
    is_active = Column(Boolean, default=True, index=True)
    triggered_at = Column(UTCDateTime, server_default=func.now())
    recovered_at = Column(UTCDateTime)
    acknowledged_at = Column(UTCDateTime)
    acknowledged_by = Column(String(100))
    acknowledge_reason = Column(Text)  # Reason for acknowledgment
    
    # Suppress notification fields
    is_suppressed = Column(Boolean, default=False)  # Whether notifications are suppressed
    suppress_until = Column(UTCDateTime)  # Suppress until this time (null = until resolved)
    
    # Extended fields for cascade impact
    details = Column(JSON)  # {is_root_cause, impact_count, affected_hostnames, ...}
    
    # Relationships
    device = relationship("Device", back_populates="alerts")
    link = relationship("MergedLink", back_populates="alerts")
    history = relationship("AlertHistory", back_populates="alert", cascade="all, delete-orphan")
    
    @property
    def quiet(self) -> bool:
        """
        Nobody wants to be told about this one, for now.

        is_suppressed alone is what was asked for; a time that has passed is
        over. Read on its own it kept an alert silenced for half an hour
        silent for good, its recovery included.
        """
        return bool(self.is_suppressed) and (self.suppress_until is None or self.suppress_until > utcnow())

    def __repr__(self):
        return f"<Alert(id={self.id}, type='{self.alert_type}', active={self.is_active})>"


class AlertHistory(Base):
    """Alert state change history"""
    __tablename__ = "alert_history"
    
    id = Column(Integer, primary_key=True, index=True)
    alert_id = Column(Integer, ForeignKey("alerts.id", ondelete="CASCADE"), nullable=False)
    event_type = Column(String(50))  # triggered, escalated, recovered, acknowledged, unsuppressed
    event_time = Column(UTCDateTime, server_default=func.now())
    details = Column(JSON)  # {acknowledged_by, reason, suppress_duration, ...}
    
    # Soft delete fields
    is_deleted = Column(Boolean, default=False)
    deleted_at = Column(UTCDateTime)
    deleted_by = Column(String(100))
    delete_reason = Column(Text)
    
    # Relationships
    alert = relationship("Alert", back_populates="history")
