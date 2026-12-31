"""
Telling the browsers that something changed.

The collector writes to the database in one process, the browser talks to
another, and the two share no memory (docs/SDD-API.md section 8). What they do
share is PostgreSQL, which can carry the news itself:

    collector / API  --commit + NOTIFY-->  PostgreSQL
                                              |  LISTEN (one connection)
                                              v
    browser  <--Server-Sent Events--  LiveHub in the web process

One connection per web process, however many browsers are watching: the hub
fans out in memory. The events carry topic names only ("alerts", "devices");
the page then asks the ordinary REST endpoint, so permissions and
serialisation stay in one place.

Server-Sent Events rather than a WebSocket because the traffic is one way,
because it is an ordinary GET - which means the login check, the roles and
the reverse proxy apply to it unchanged (app/core/security_middleware.py lets
a WebSocket scope through untouched) - and because the browser reconnects by
itself.

**This makes the page as fresh as the database, not as fresh as the network.**
How soon the database knows is the collector's business: the fast loop
(COLLECTOR_FAST_INTERVAL, 60 s) or an SNMP trap (COLLECTOR_TRAP_ENABLED).

On SQLite, which is what a developer runs with, there is no NOTIFY. Commits of
this process are announced directly, and `PRAGMA data_version` - a counter
SQLite moves when *another* connection commits - is read once a second to
notice the collector's.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import signal
import threading
import time
from typing import Any, AsyncIterator, Dict, FrozenSet, Iterable, Optional, Set

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.core.auth import session_principal
from app.db import changes
from app.db.database import async_session_maker, engine

logger = logging.getLogger(__name__)

# How long to collect further topics after the first one, so that a commit
# that touches three tables, or three commits in a row, is one event
SETTLE = 0.25
# At most one event per second and browser, however busy the database is
MIN_INTERVAL = 1.0
# Measurements only: during an inventory cycle every device commits one
METRICS_INTERVAL = 5.0
# An event that says nothing. It keeps proxies and NAT from calling the
# connection idle, and it is an event rather than an SSE comment because the
# browser does not show a page the comments: this way the page can tell a
# quiet night from a connection that died without a word
# (frontend/src/core/live.js).
HEARTBEAT = 15.0
# How often a stream checks that its login still exists. Logging out, being
# disabled or getting another role is announced ("accounts") and checked at
# once; this is for what nobody writes down, a session that expired.
SESSION_CHECK = 30.0

LISTENER_PING = 30.0
SQLITE_POLL = 1.0


class Subscriber:
    """
    One open stream.

    Holds a *set* of topics rather than a queue of events: a browser on a slow
    link that missed five "alerts changed" needs to hear it once, and nothing
    grows while it is not reading.
    """

    def __init__(self) -> None:
        self._since: Dict[str, float] = {}
        self._sent: Dict[bool, float] = {}
        self._state_changed = False
        self._wake = asyncio.Event()

    def add(self, topics: Iterable[str]) -> None:
        now = time.monotonic()
        for topic in topics:
            self._since.setdefault(topic, now)
        self._wake.set()

    def notice_state(self) -> None:
        self._state_changed = True
        self._wake.set()

    def _due(self, metrics: bool) -> Optional[float]:
        waiting = [t for topic, t in self._since.items() if (topic == changes.METRICS) == metrics]
        if not waiting:
            return None
        gap = METRICS_INTERVAL if metrics else MIN_INTERVAL
        return max(min(waiting) + SETTLE, self._sent.get(metrics, float("-inf")) + gap)

    async def next(self, timeout: float) -> Optional[Set[str]]:
        """
        The topics to send now; an empty set if `timeout` passed without any;
        None if the hub's own state changed.
        """
        deadline = time.monotonic() + timeout
        while True:
            if self._state_changed:
                self._state_changed = False
                return None
            now = time.monotonic()
            urgent, metrics = self._due(False), self._due(True)
            if urgent is not None and urgent <= now or metrics is not None and metrics <= now:
                # Whichever is due takes everything along: the page is about
                # to ask the server anyway
                topics = set(self._since)
                self._since.clear()
                if topics - {changes.METRICS}:
                    self._sent[False] = now
                if changes.METRICS in topics:
                    self._sent[True] = now
                return topics
            if now >= deadline:
                return set()
            until = min(t for t in (urgent, metrics, deadline) if t is not None)
            self._wake.clear()
            try:
                await asyncio.wait_for(self._wake.wait(), max(0.0, until - now))
            except asyncio.TimeoutError:
                pass


class LiveHub:
    def __init__(self) -> None:
        self._subscribers: Set[Subscriber] = set()
        self._task: Optional[asyncio.Task] = None
        self._unsubscribe = None
        # True while news from the database is actually arriving. A browser
        # is told when it is not, and goes back to asking on a timer.
        self.connected = False
        self.closing = False

    # -- lifecycle ---------------------------------------------------------

    def start(self) -> None:
        self.closing = False
        postgres = engine.dialect.name == "postgresql"
        if not postgres:
            self._unsubscribe = changes.on_local_commit(self._on_local_commit)
        self._task = asyncio.create_task(self._listen() if postgres else self._watch_sqlite())

    async def stop(self) -> None:
        self.close()
        if self._unsubscribe:
            self._unsubscribe()
            self._unsubscribe = None
        if self._task:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None
        self.connected = False

    def close(self) -> None:
        """End every stream. The browsers reconnect to whoever comes next."""
        self.closing = True
        for sub in self._subscribers:
            sub.notice_state()

    def close_on_sigterm(self) -> None:
        """
        End the streams as soon as the process is asked to stop.

        uvicorn waits for open connections before it runs the lifespan
        shutdown, and a stream never ends by itself - so with one browser
        open, `systemctl restart` would sit there until its timeout, and an
        upgrade would think the new version had not come up.
        """
        if threading.current_thread() is not threading.main_thread():
            return
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGTERM, signal.SIGINT):
            previous = signal.getsignal(sig)
            if not callable(previous):
                continue

            def handler(signum, frame, previous=previous):
                loop.call_soon_threadsafe(self.close)
                previous(signum, frame)

            signal.signal(sig, handler)

    # -- fan out -----------------------------------------------------------

    def subscribe(self) -> Subscriber:
        sub = Subscriber()
        self._subscribers.add(sub)
        return sub

    def unsubscribe(self, sub: Subscriber) -> None:
        self._subscribers.discard(sub)

    def publish(self, topics: Iterable[str]) -> None:
        topics = set(topics)
        if topics:
            for sub in self._subscribers:
                sub.add(topics)

    def _set_connected(self, value: bool) -> None:
        if value == self.connected:
            return
        self.connected = value
        for sub in self._subscribers:
            sub.notice_state()
        if value:
            # Whatever happened while nobody was listening is not coming
            # again, so have every page ask for everything once
            self.publish(changes.ALL_TOPICS)

    # -- PostgreSQL --------------------------------------------------------

    async def _listen(self) -> None:
        # Its own connection, outside the pool: it is held for the life of the
        # process, and the pool belongs to requests
        listener = create_async_engine(
            engine.url, poolclass=NullPool, isolation_level="AUTOCOMMIT"
        )
        delay = 1.0
        while True:
            try:
                async with listener.connect() as conn:
                    raw: Any = (await conn.get_raw_connection()).driver_connection
                    lost = asyncio.Event()
                    raw.add_termination_listener(lambda *_: lost.set())
                    await raw.add_listener(
                        changes.CHANNEL,
                        lambda _conn, _pid, _channel, payload: self.publish(changes.decode(payload)),
                    )
                    logger.info("Live updates: listening for database changes")
                    self._set_connected(True)
                    delay = 1.0
                    while not lost.is_set():
                        try:
                            await asyncio.wait_for(lost.wait(), LISTENER_PING)
                        except asyncio.TimeoutError:
                            # A connection that died without a word (a
                            # firewall that forgot it) looks exactly like a
                            # quiet night. Ask.
                            await raw.execute("SELECT 1", timeout=10)
                raise ConnectionError("the database closed the connection")
            except asyncio.CancelledError:
                await listener.dispose()
                raise
            except Exception as exc:
                self._set_connected(False)
                logger.warning(
                    "Live updates interrupted (%s), trying again in %.0f s; "
                    "pages refresh on a timer until then", exc, delay
                )
            await asyncio.sleep(delay)
            delay = min(delay * 2, 30.0)

    # -- SQLite ------------------------------------------------------------

    def _on_local_commit(self, topics: FrozenSet[str]) -> None:
        self.publish(topics)

    async def _watch_sqlite(self) -> None:
        while True:
            try:
                # The counter is only comparable on one connection, so this
                # one is kept
                async with engine.connect() as conn:
                    self._set_connected(True)
                    seen_version = None
                    while True:
                        version = (await conn.execute(text("PRAGMA data_version"))).scalar()
                        await conn.rollback()
                        if seen_version is not None and version != seen_version:
                            # SQLite says neither what changed nor who did it:
                            # our own commits, on their own connections, move
                            # the counter too. Asking once too often costs a
                            # developer nothing; taking the collector's commit
                            # for one of ours leaves the page wrong.
                            self.publish(changes.ALL_TOPICS)
                        seen_version = version
                        await asyncio.sleep(SQLITE_POLL)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self._set_connected(False)
                logger.warning("Live updates interrupted: %s", exc)
                await asyncio.sleep(5)


hub = LiveHub()


def _build_id() -> str:
    """
    Which build of the interface this process serves.

    A wall display keeps a page open for weeks. When an upgrade replaces the
    interface under it, the reconnecting stream carries a different id and the
    page reloads itself instead of running last month's code against this
    month's API.
    """
    index = os.path.join(
        os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "static", "app", "index.html"
    )
    try:
        with open(index, "rb") as fh:
            return hashlib.sha256(fh.read()).hexdigest()[:12]
    except OSError:
        return "none"


BUILD = _build_id()


def _event(name: str, data: Dict[str, Any]) -> str:
    return f"event: {name}\ndata: {json.dumps(data)}\n\n"


async def _still_logged_in(token: str) -> bool:
    """
    The same question the middleware asks of every request, asked again of a
    request that never ends: logging out, being disabled or being downgraded
    has to stop the stream too. Does not count as activity (touch=False), or a
    forgotten tab would keep its own session alive forever.
    """
    try:
        async with async_session_maker() as db:
            principal = await session_principal(db, token, touch=False)
    except Exception:
        # The database being away is not a reason to log anybody out
        return True
    return (
        principal is not None
        and principal.at_least("viewer")
        and not principal.must_change_password
    )


async def stream(token: str) -> AsyncIterator[str]:
    sub = hub.subscribe()
    try:
        # `retry` is how soon the browser tries again after losing us
        yield "retry: 2000\n" + _event("hello", {"live": hub.connected, "build": BUILD})
        checked = time.monotonic()
        while not hub.closing:
            topics = await sub.next(HEARTBEAT)
            if hub.closing:
                return
            # No database session is held between checks: a stream lives for
            # days, and a pool of thirty would be gone after thirty tabs
            if "accounts" in (topics or ()) or time.monotonic() - checked >= SESSION_CHECK:
                checked = time.monotonic()
                if not await _still_logged_in(token):
                    yield _event("logout", {})
                    return
            if topics is None:
                yield _event("state", {"live": hub.connected})
            elif topics:
                yield _event("change", {"topics": sorted(topics)})
            else:
                yield _event("ping", {})
    finally:
        hub.unsubscribe(sub)
