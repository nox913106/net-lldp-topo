"""
The stream that tells an open page what changed (app/core/live.py).

Server-sent events: one long response, which the browser reopens by itself.

    event: hello
    data: {"topics": {"alerts": [41, 3.2], ...},     every topic: counter, and
           "build": "0f3c..."}                       seconds since it changed;
                                                     the version of the pages

    data: {"alerts": 42, "devices": 1207}            the ones that moved

    event: ping                                      nothing did; still here
    data: {}

    event: bye                                       the session is over
    data: {}
"""
import json
import logging
import time
from typing import AsyncIterator, Dict

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.exc import SQLAlchemyError

from app.core import live
from app.core.auth import COOKIE, Principal, session_alive
from app.core.clock import utcnow
from app.core.pages import BUILD
from app.db.database import async_session_maker

logger = logging.getLogger(__name__)
router = APIRouter()

PING_SECONDS = 20.0
# A revoked or expired session, or a changed role, ends within this long. The
# data itself is checked on every request, as always.
CHECK_SESSION_SECONDS = 30.0


def _message(data: dict, name: str = "") -> str:
    head = f"event: {name}\n" if name else ""
    return f"{head}data: {json.dumps(data, separators=(',', ':'))}\n\n"


def _seen_by(principal: Principal) -> Dict[str, int]:
    admin = principal.at_least("admin")
    return {topic: seq for topic, (seq, _) in live.hub.topics.items()
            if admin or topic not in live.ADMIN_TOPICS}


async def _stream(token: str, principal: Principal) -> AsyncIterator[str]:
    hub = live.hub
    hub.pages += 1
    try:
        try:
            await hub.refresh()     # nobody may have been looking until now
        except (SQLAlchemyError, OSError):
            return                  # the page tries again
        sent = _seen_by(principal)
        now = utcnow()
        yield "retry: 3000\n" + _message({"topics": {
            topic: [seq, max(0.0, round((now - hub.topics[topic][1]).total_seconds(), 1))]
            for topic, seq in sent.items()}, "build": BUILD}, "hello")
        spoke = checked = time.monotonic()
        while not hub.closing:
            # Compare first and wait only when nothing moved, with nothing
            # awaited in between: what changes while a message is being sent
            # is in the next round, not missed.
            seen = _seen_by(principal)
            moved = {topic: seq for topic, seq in seen.items() if sent.get(topic) != seq}
            if moved:
                sent, spoke = seen, time.monotonic()
                yield _message(moved)
                continue
            await hub.wait(min(PING_SECONDS, CHECK_SESSION_SECONDS) / 2)
            clock = time.monotonic()
            if clock - checked >= CHECK_SESSION_SECONDS:
                checked = clock
                try:
                    async with async_session_maker() as db:
                        current = await session_alive(db, token)
                except (SQLAlchemyError, OSError):
                    return
                if current is None or current.must_change_password or not current.at_least("viewer"):
                    yield _message({}, "bye")
                    return
                principal = current
            if clock - spoke >= PING_SECONDS:
                spoke = clock
                yield _message({}, "ping")
    finally:
        hub.pages -= 1


@router.get("")
async def live_changes(request: Request):
    """Server-sent events: which topics changed, as it happens"""
    return StreamingResponse(
        _stream(request.cookies.get(COOKIE, ""), request.state.user),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-store",
            # nginx would otherwise hold the events back until it has 4 KB
            "X-Accel-Buffering": "no",
        },
    )
