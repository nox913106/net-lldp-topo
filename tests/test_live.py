"""
The live stream: a commit in one process reaches a browser of another.

Two halves. The first asks whether every way this application writes is
noticed (app/db/changes.py), because a write that is not announced is a page
that is quietly out of date. The second runs the application under a real
uvicorn and reads the stream over a real socket: httpx's in-process transport
collects a response before handing it over, and this one never ends.
"""
import asyncio
import json
import os
import signal
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

import httpx
import pytest
from sqlalchemy import delete, insert, select, text, update

from app.core import live
from app.core.clock import utcnow
from app.db import changes
from app.db.database import async_session_maker, engine, init_db
from app.models.admin import UserSession
from app.models.alert import Alert
from app.models.device import Device
from app.models.group import DeviceGroup
from app.models.link import MergedLink, RawLink
from tests.conftest import authed_client

ROOT = Path(__file__).resolve().parent.parent
POSTGRES = engine.dialect.name == "postgresql"


def run(coro):
    async def wrapped():
        try:
            return await coro
        finally:
            await engine.dispose()
    return asyncio.run(wrapped())


async def _clean():
    await init_db()
    async with async_session_maker() as db:
        for model in (Alert, MergedLink, RawLink, Device, DeviceGroup):
            await db.execute(delete(model))
        await db.commit()


async def _device(name="live-a", ip="10.9.0.1"):
    async with async_session_maker() as db:
        device = Device(hostname=name, ip_address=ip, status="managed", cpu_percent=1.0)
        db.add(device)
        await db.commit()
        return device.id


async def _announced(write):
    """The topics one transaction announces, as the database would send them"""
    seen = []
    async with async_session_maker() as db:
        real = changes.encode

        def spy(topics):
            seen.append(set(topics))
            return real(topics)

        off = changes.on_local_commit(lambda topics: seen.append(set(topics)))
        changes.encode = spy
        try:
            await write(db)
            await db.commit()
        finally:
            changes.encode = real
            off()
    assert len(seen) <= 1, "one transaction, one announcement: %s" % seen
    return seen[0] if seen else set()


# -- what counts as a change -------------------------------------------------


def test_a_measurement_is_not_the_same_news_as_a_status():
    async def scenario():
        await _clean()
        device_id = await _device()

        async def measure(db):
            device = await db.get(Device, device_id)
            device.cpu_percent = 55.0
            device.last_seen = utcnow()
            device.status = "managed"      # the collector always assigns it

        async def go_dark(db):
            (await db.get(Device, device_id)).status = "offline"

        async def nothing(db):
            (await db.get(Device, device_id)).status = "offline"

        return [await _announced(w) for w in (measure, go_dark, nothing)]

    assert run(scenario()) == [{"metrics"}, {"devices"}, set()]


def test_the_bulk_writers_are_noticed_too():
    """They go through Session.execute(), which no flush event ever sees"""
    async def scenario():
        await _clean()
        device_id = await _device()

        async def fast_loop(db):
            await db.execute(update(Device), [{"id": device_id, "status": "offline"}])

        async def adding(db):
            await db.execute(insert(DeviceGroup), [{"name": "g"}])

        async def removing(db):
            await db.execute(delete(DeviceGroup))

        async def reading(db):
            await db.execute(select(Device))

        async def raw(db):
            await db.execute(text("UPDATE devices SET model = 'x'"))
            changes.mark(db, "devices")

        # Every request refreshes the session's idle timer: not news. Ending
        # one is.
        async def looking_at_a_page(db):
            await db.execute(update(UserSession).values(last_seen_at=utcnow()))

        async def logging_out(db):
            await db.execute(delete(UserSession).where(UserSession.id == -1))

        return [await _announced(w) for w in (
            fast_loop, adding, removing, reading, raw, looking_at_a_page, logging_out)]

    assert run(scenario()) == [
        {"devices"}, {"groups"}, {"groups"}, set(), {"devices"}, set(), {"accounts"}]


def test_a_rollback_announces_nothing():
    async def scenario():
        await _clean()

        async def write(db):
            db.add(DeviceGroup(name="never"))
            await db.flush()
            await db.rollback()

        return await _announced(write)

    assert run(scenario()) == set()


def test_every_topic_is_one_a_page_can_be_told_about():
    from app.db.database import Base
    tables = set(Base.metadata.tables)
    assert set(changes.TABLE_TOPIC) <= tables, "a topic for a table that does not exist"
    assert changes.decode("alerts,nonsense,devices") == {"alerts", "devices"}


# -- coalescing ----------------------------------------------------------------


def test_a_burst_is_one_event_and_nothing_is_lost(monkeypatch):
    monkeypatch.setattr(live, "SETTLE", 0.05)
    monkeypatch.setattr(live, "MIN_INTERVAL", 0.2)
    monkeypatch.setattr(live, "METRICS_INTERVAL", 0.6)

    async def scenario():
        sub = live.Subscriber()
        for topic in ("devices", "alerts", "devices", "metrics"):
            sub.add({topic})
        first = await sub.next(1)
        # Straight after: held back, not dropped
        started = time.monotonic()
        sub.add({"alerts"})
        second = await sub.next(1)
        waited = time.monotonic() - started
        sub.add({"metrics"})
        started = time.monotonic()
        third = await sub.next(2)
        waited_metrics = time.monotonic() - started
        quiet = await sub.next(0.05)
        return first, second, waited, third, waited_metrics, quiet

    first, second, waited, third, waited_metrics, quiet = asyncio.run(scenario())
    assert first == {"devices", "alerts", "metrics"}
    assert second == {"alerts"} and 0.1 < waited < 0.5
    assert third == {"metrics"} and waited_metrics > waited
    assert quiet == set()


# -- the real thing ------------------------------------------------------------


def _free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Stream(threading.Thread):
    """Reads /api/v1/events and keeps what arrived, with the time it did"""

    def __init__(self, base, cookies):
        super().__init__(daemon=True)
        self.base, self.cookies = base, cookies
        self.events, self.ended, self.status = [], None, None
        self.headers = {}
        self.start()

    def run(self):
        try:
            with httpx.stream("GET", self.base + "/api/v1/events", cookies=self.cookies,
                              timeout=httpx.Timeout(10, read=60)) as r:
                self.status, self.headers = r.status_code, r.headers
                name = None
                for line in r.iter_lines():
                    if line.startswith("event: "):
                        name = line[7:]
                    elif line.startswith("data: "):
                        self.events.append((time.monotonic(), name, json.loads(line[6:])))
        except httpx.HTTPError:
            pass
        self.ended = time.monotonic()

    def wait(self, matches, timeout=8.0):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            for at, name, data in list(self.events):
                if matches(name, data):
                    return at
            if self.ended and not any(matches(n, d) for _, n, d in self.events):
                break
            time.sleep(0.01)
        pytest.fail("never arrived; got %s" % [(n, d) for _, n, d in self.events])


@pytest.fixture(scope="module")
def server(tmp_path_factory):
    """(base url, process, cookies) of the application under uvicorn"""
    root = tmp_path_factory.mktemp("live")
    port = _free_port()
    env = dict(os.environ, APP_DATA_DIR=str(root), APP_SECRET_KEY="0" * 64)

    async def account():
        from app.core import auth
        await init_db()
        async with async_session_maker() as db:
            await auth.create_local_user(db, "live-viewer", authed_client.PASSWORD, "viewer")

    run(account())
    log = open(root / "app.log", "wb")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)],
        cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT)
    base = f"http://127.0.0.1:{port}"
    for _ in range(150):
        try:
            if httpx.get(base + "/health/ready", timeout=1).status_code == 200:
                break
        except httpx.HTTPError:
            time.sleep(0.1)
    else:
        proc.kill()
        pytest.fail((root / "app.log").read_text())
    yield base, proc
    if proc.poll() is None:
        proc.kill()
    proc.wait()


def _login(base, username="live-viewer"):
    r = httpx.post(base + "/api/v1/auth/login", headers={"X-Requested-With": "t"},
                   json={"username": username, "password": authed_client.PASSWORD})
    assert r.status_code == 200, r.text
    return {"mft_session": r.cookies["mft_session"]}


def test_the_stream_needs_a_login(server):
    base, _ = server
    assert httpx.get(base + "/api/v1/events", timeout=5).status_code == 401


def test_a_commit_in_another_process_reaches_the_browser(server):
    """
    This test process plays the collector: it shares nothing with the server
    but the database.
    """
    base, _ = server
    stream = Stream(base, _login(base))
    stream.wait(lambda n, d: n == "hello" and d["live"] is True)
    assert stream.headers["content-type"].startswith("text/event-stream")
    # Without this nginx holds the events back (deploy/nginx.conf buffers)
    assert stream.headers["x-accel-buffering"] == "no"
    time.sleep(1.5)  # past whatever the login itself wrote
    stream.events.clear()

    async def collector():
        await _clean()
        await _device("live-b", "10.9.0.2")
        return time.monotonic()

    committed = run(collector())
    arrived = stream.wait(lambda n, d: n == "change" and "devices" in d["topics"])
    # On SQLite the counter is read once a second; NOTIFY is immediate
    assert arrived - committed < (1.5 if POSTGRES else 3.5)


def test_logging_out_ends_the_stream(server):
    """At once, not at the next 30-second check: the page behind it still shows the network"""
    base, _ = server
    cookies = _login(base)
    stream = Stream(base, cookies)
    stream.wait(lambda n, d: n == "hello")
    asked = time.monotonic()
    r = httpx.post(base + "/api/v1/auth/logout", cookies=cookies, headers={"X-Requested-With": "t"})
    assert r.status_code == 200
    assert stream.wait(lambda n, d: n == "logout") - asked < 5


def test_an_account_that_may_no_longer_look_stops_watching(server):
    """
    Turned into a guest, the session itself lives on - it is what shows "ask
    your administrator". The map behind it must not.
    """
    from app.core import auth
    from app.models.admin import User

    async def account(role):
        async with async_session_maker() as db:
            await auth.create_local_user(db, "live-demoted", authed_client.PASSWORD, role)

    async def downgrade():
        async with async_session_maker() as db:
            await db.execute(update(User).where(User.username == "live-demoted").values(role="guest"))
            await db.commit()
        return time.monotonic()

    base, _ = server
    run(account("viewer"))
    cookies = _login(base, "live-demoted")
    stream = Stream(base, cookies)
    stream.wait(lambda n, d: n == "hello")

    asked = run(downgrade())
    assert stream.wait(lambda n, d: n == "logout") - asked < 5
    me = httpx.get(base + "/api/v1/auth/me", cookies=cookies)
    assert me.status_code == 200 and me.json()["role"] == "guest"
    page = httpx.get(base + "/", cookies=cookies, headers={"Accept": "text/html"})
    assert page.status_code == 303 and page.headers["location"].startswith("/login")


def test_watching_does_not_keep_a_session_alive():
    from datetime import timedelta

    from app.core import auth
    from app.core.passwords import token_hash
    from app.models.admin import User

    async def scenario():
        await init_db()
        async with async_session_maker() as db:
            user, _ = await auth.create_local_user(db, "live-idle", authed_client.PASSWORD, "viewer")
            token = await auth.start_session(db, user, "", "")
            old = utcnow() - timedelta(minutes=5)
            await db.execute(update(UserSession).where(
                UserSession.token_hash == token_hash(token)).values(last_seen_at=old))
            await db.commit()

            async def last_seen():
                return (await db.execute(select(UserSession.last_seen_at).where(
                    UserSession.token_hash == token_hash(token)))).scalar_one()

            before = await last_seen()
            assert await live._still_logged_in(token)
            after_stream = await last_seen()
            await auth.session_principal(db, token)
            after_request = await last_seen()
            await db.execute(delete(User).where(User.username == "live-idle"))
            await db.commit()
            return before, after_stream, after_request

    before, after_stream, after_request = run(scenario())
    assert after_stream == before, "an open tab would never time out"
    assert after_request > before


def test_a_restart_does_not_wait_for_the_browsers(server):
    """Last in the file: it stops the server the tests above share"""
    base, proc = server
    stream = Stream(base, _login(base))
    stream.wait(lambda n, d: n == "hello")
    started = time.monotonic()
    proc.send_signal(signal.SIGTERM)
    proc.wait(timeout=15)
    assert time.monotonic() - started < 5
    stream.join(5)
    assert stream.ended
