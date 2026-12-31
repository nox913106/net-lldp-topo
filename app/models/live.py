"""
What the open pages are told about: one row per topic.

See app/core/live.py for how it is written and read.
"""
from sqlalchemy import BigInteger, Column, String

from app.db.database import Base
from app.db.types import UTCDateTime


class LiveTopic(Base):
    """How many times something about this topic was saved, by any process"""
    __tablename__ = "live_topics"

    topic = Column(String(32), primary_key=True)
    # Compared for being different, never for being larger: restoring a
    # backup takes it back to an earlier value.
    seq = Column(BigInteger, nullable=False, default=0)
    changed_at = Column(UTCDateTime, nullable=False)
