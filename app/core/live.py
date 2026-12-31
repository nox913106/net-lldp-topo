"""
Telling the open pages that something changed, the moment it does.

The data the pages show is written by another process: the collector polls
the devices and receives their traps, the web application answers the
browser. They share a database and nothing else, so that is where the
message goes:

  1. In every process, a hook on the database session notes which tables a
     transaction wrote. Nothing has to be called where the data is saved, so
     nothing can be forgotten there.
  2. After the commit, ``Announcer`` adds one to the row of each topic in
     ``live_topics`` - in a transaction of its own, at most once a second
     however much was written. Never inside the transaction that saved the
     data: every device's poll would then wait for the same row.
  3. In the web application, ``Hub`` reads that table once a second while a
     page is open, and not at all otherwise.
  4. ``GET /api/v1/live`` (app/api/live.py) sends the topics that moved to
     the pages (server-sent events), which then fetch what they show.

Only names and counters travel here, never data: a page gets the data from
the same endpoints as always, with the same checks.

A process that dies between 1 and 2 loses the message, not the data; the
pages also refresh on a slow timer of their own, as they always have.
"""
from __future__ import annotations

import asyncio
import logging
import re
import signal
import threading
from datetime import datetime, timezone
from typing import Any, Dict, FrozenSet, Iterable, Optional, Set, Tuple

from sqlalchemy import event, insert, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import TextClause

from app.core import runner
from app.core.clock import utcnow
from app.db import database
from app.models.live import LiveTopic

logger = logging.getLogger(__name__)

# Which topic a table belongs to. A table that is not here is announced to
# nobody: sessions (written on every login and once a minute per user) and
# the address table (nothing shows it) are left out on purpose.
TOPIC_OF_TABLE: Dict[str, str] = {
    "devices": "devices",
    "raw_links": "links",
    "merged_links": "links",
    "exclude_rules": "links",
    "alerts": "alerts",
    "alert_history": "alerts",
    "alert_profiles": "profiles",
    "device_groups": "groups",
    "device_group_members": "groups",
    "collector_leases": "collector",
    "users": "accounts",
    "audit_log": "audit",
    "system_settings": "system",
    "notification_events": "notify",
    "notification_deliveries": "notify",
}
NOT_ANNOUNCED: FrozenSet[str] = frozenset({"user_sessions", "device_addresses", "live_topics"})

# Not a table: the SNMP and discovery settings live in a file
# (app/core/app_settings.py), and whoever writes it calls touch()
SETTINGS = "settings"

# What only an administrator may read is only announced to administrators
ADMIN_TOPICS: FrozenSet[str] = frozenset({"accounts", "audit", "system", "notify", "jobs"})

# Not a table either: the jobs root runs (app/core/runner.py) are files. The
# application may only read them, so nothing there calls touch(); the
# directory says when something in it last changed.
JOBS = "jobs"

# Wait this long after the first change for the ones that come with it
GATHER_SECONDS = 0.25
# and write no more often than this. A poll of 500 devices commits hundreds
# of times in a minute.
WRITE_EVERY_SECONDS = 1.0
# How often the web application looks for what other processes announced
LOOK_EVERY_SECONDS = 1.0


# --------------------------------------------------------------- 1. noticing

_INFO = "live_topics"
_WRITES = re.compile(r"\s*(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM)\s+\"?(\w+)", re.I)


def _note(session: Session, table: Optional[str]) -> None:
    topic = TOPIC_OF_TABLE.get(table or "")
    if topic:
        session.info.setdefault(_INFO, set()).add(topic)


@event.listens_for(Session, "after_flush")
def _after_flush(session: Session, _context: Any) -> None:
    for obj in session.new:
        _note(session, getattr(obj, "__tablename__", None))
    for obj in session.deleted:
        _note(session, getattr(obj, "__tablename__", None))
    for obj in session.dirty:
        table = getattr(obj, "__tablename__", None)
        # "dirty" includes objects that were assigned the value they had
        if table in TOPIC_OF_TABLE and session.is_modified(obj):
            _note(session, table)


@event.listens_for(Session, "do_orm_execute")
def _on_execute(state: Any) -> None:
    # The collector's bulk writes: execute(update(Device), rows)
    if state.is_insert or state.is_update or state.is_delete:
        _note(state.session, getattr(getattr(state.statement, "table", None), "name", None))
    elif isinstance(state.statement, TextClause):
        # and the leases, whose SQL is written out (app/core/lease.py)
        written = _WRITES.match(state.statement.text)
        if written:
            _note(state.session, written.group(1).lower())


@event.listens_for(Session, "after_commit")
def _after_commit(session: Session) -> None:
    topics = session.info.pop(_INFO, None)
    if topics:
        touch(*topics)


@event.listens_for(Session, "after_soft_rollback")
def _after_rollback(session: Session, previous_transaction: Any) -> None:
    # Not for a savepoint: what was written before it is still going to be
    # committed. One announcement too many costs a page one request.
    if previous_transaction.parent is None:
        session.info.pop(_INFO, None)


# ------------------------------------------------------------- 2. announcing

class Announcer:
    """Writes this process's changes to ``live_topics``"""

    def __init__(self, ignore: Iterable[str] = ()):
        self.ignore = frozenset(ignore)
        self.pending: Set[str] = set()
        self._wake = asyncio.Event()
        self._task: Optional[asyncio.Task] = None

    def touch(self, topics: Iterable[str]) -> None:
        fresh = set(topics) - self.ignore
        if fresh:
            self.pending |= fresh
            self._wake.set()

    def start(self) -> None:
        self._task = asyncio.create_task(self._run(), name="live-announcer")

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None
        # What was saved on the way out, e.g. the leases being given back
        await self.write()

    async def _run(self) -> None:
        while True:
            await self._wake.wait()
            await asyncio.sleep(GATHER_SECONDS)
            self._wake.clear()
            if not await self.write():
                self._wake.set()        # still pending: again in a second
            await asyncio.sleep(WRITE_EVERY_SECONDS)

    async def write(self) -> bool:
        """One round. False when it could not be written; nothing is lost then."""
        topics, self.pending = self.pending, set()
        if not topics:
            return True
        now = utcnow()
        try:
            async with database.async_session_maker() as db:
                # In one order, so that two processes cannot wait for each other
                for topic in sorted(topics):
                    result = await db.execute(
                        update(LiveTopic).where(LiveTopic.topic == topic)
                        .values(seq=LiveTopic.seq + 1, changed_at=now)
                        .execution_options(synchronize_session=False))
                    if not result.rowcount:  # type: ignore[attr-defined]
                        await db.execute(insert(LiveTopic).values(topic=topic, seq=1, changed_at=now))
                await db.commit()
        except asyncio.CancelledError:
            self.pending |= topics      # stop() writes them
            raise
        except (SQLAlchemyError, OSError) as e:
            # The database is away, or another process created the row first
            self.pending |= topics
            logger.debug("Announcing %s failed, will try again: %s", sorted(topics), e)
            return False
        if hub.running:
            hub.look_now()
        return True


_announcer: Optional[Announcer] = None


def touch(*topics: str) -> None:
    """Something about these topics was saved"""
    if _announcer is not None:
        _announcer.touch(topics)


async def start_announcing(ignore: Iterable[str] = ()) -> None:
    global _announcer
    _announcer = Announcer(ignore)
    _announcer.start()


async def stop_announcing() -> None:
    global _announcer
    if _announcer is not None:
        announcer, _announcer = _announcer, None
        await announcer.stop()


# --------------------------------------------------------------- 3. watching

class Hub:
    """
    The web application's copy of ``live_topics``, and who waits for it.

    There is no queue per page. A page's stream remembers what it last sent
    and compares it with ``topics``; one that was slow gets the newest state
    once, not everything it missed.
    """

    def __init__(self) -> None:
        self.topics: Dict[str, Tuple[int, datetime]] = {}
        self.running = False
        self.closing = False
        self.pages = 0
        self._changed: asyncio.Event = asyncio.Event()
        self._look: asyncio.Event = asyncio.Event()
        self._task: Optional[asyncio.Task] = None
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    async def start(self) -> None:
        # The events are made here: they belong to the loop that runs now
        self._changed, self._look = asyncio.Event(), asyncio.Event()
        self._loop = asyncio.get_running_loop()
        self.closing, self.running = False, True
        self._task = asyncio.create_task(self._run(), name="live-hub")

    async def stop(self) -> None:
        self.close()
        self.running = False
        if self._task is not None:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None

    def close(self) -> None:
        """End every stream. The pages connect again by themselves."""
        self.closing = True
        self._tell()

    def close_from_signal(self) -> None:
        if self._loop is not None and not self._loop.is_closed():
            self._loop.call_soon_threadsafe(self.close)

    def _tell(self) -> None:
        # Everybody waiting on this event wakes up; the next wait is on a new
        # one, so nobody can miss it and nobody has to reset it
        changed, self._changed = self._changed, asyncio.Event()
        changed.set()

    def look_now(self) -> None:
        self._look.set()

    async def wait(self, timeout: float) -> None:
        """Until something changed, or for this long"""
        try:
            await asyncio.wait_for(self._changed.wait(), timeout)
        except asyncio.TimeoutError:
            pass

    async def refresh(self) -> None:
        async with database.async_session_maker() as db:
            rows = (await db.execute(
                select(LiveTopic.topic, LiveTopic.seq, LiveTopic.changed_at))).all()
        topics = {row[0]: (int(row[1]), row[2]) for row in rows}
        jobs = runner.changed_at()
        if jobs is not None:
            topics[JOBS] = (int(jobs * 1_000_000), datetime.fromtimestamp(jobs, timezone.utc))
        if topics != self.topics:
            self.topics = topics
            self._tell()

    async def _run(self) -> None:
        failed = False
        while True:
            if self.pages:
                try:
                    await self.refresh()
                    failed = False
                except (SQLAlchemyError, OSError) as e:
                    if not failed:      # once, not every second of an outage
                        logger.warning("Reading what changed failed: %s", e)
                    failed = True
            self._look.clear()
            try:
                await asyncio.wait_for(self._look.wait(), LOOK_EVERY_SECONDS)
            except asyncio.TimeoutError:
                pass


hub = Hub()


def end_streams_on_shutdown() -> None:
    """
    Let the server stop while pages are open.

    uvicorn waits for every response to finish before it runs the
    application's own shutdown, and a stream never finishes: a restart would
    hang until systemd loses patience and kills the process. So the streams
    are ended when the signal arrives, before uvicorn starts to wait.
    """
    if threading.current_thread() is not threading.main_thread():
        return      # a test client; there is no server to stop
    for number in (signal.SIGTERM, signal.SIGINT):
        previous = signal.getsignal(number)
        if not callable(previous) or getattr(previous, "_ends_streams", False):
            continue

        def handler(signum: int, frame: Any, previous: Any = previous) -> None:
            hub.close_from_signal()
            previous(signum, frame)

        handler._ends_streams = True  # type: ignore[attr-defined]
        signal.signal(number, handler)
