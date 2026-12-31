"""
The live updates, across processes: something is saved, an open page hears it.

The part that can only go wrong for real is that the data is written by one
process and the page is connected to another (app/core/live.py), so the
end-to-end tests start the application the way the systemd unit does and
write to its database from here, the way the collector does.
"""
import asyncio
import contextlib
import json
import os
import signal
import subprocess
import sys
import time
import uuid
from pathlib import Path

import pytest
from sqlalchemy import insert, select, update

from test_proxy_auth import _free_tcp_port, _wait_until_listening

ROOT = Path(__file__).resolve().parent.parent


def _run(coro):
    async def wrapped():
        from app.db.database import engine
        try:
            return await coro
        finally:
            await engine.dispose()      # asyncpg: a pool belongs to one loop
    return asyncio.run(wrapped())


def _name(prefix="live"):
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


async def _seqs():
    from app.db.database import async_session_maker
    from app.models.live import LiveTopic
    async with async_session_maker() as db:
        return {t: s for t, s in (await db.execute(select(LiveTopic.topic, LiveTopic.seq))).all()}


# --------------------------------------------------------- what is noticed

def test_every_table_is_either_announced_or_left_out_on_purpose():
    """A new table must be decided about, or its page silently goes stale"""
    from app.core import live
    from app.db.database import Base
    from app.models import admin, alert, collector, device, group, link, profile  # noqa: F401
    from app.models import live as live_model  # noqa: F401

    tables = set(Base.metadata.tables)
    decided = set(live.TOPIC_OF_TABLE) | live.NOT_ANNOUNCED
    assert tables == decided, tables ^ decided
    assert not set(live.TOPIC_OF_TABLE) & live.NOT_ANNOUNCED
    assert live.ADMIN_TOPICS <= set(live.TOPIC_OF_TABLE.values()) | {live.JOBS}


def _noticed(work):
    """The topics touched by work(session factory)"""
    async def go():
        from app.core import live
        from app.db.database import async_session_maker, init_db
        await init_db()
        announcer = live.Announcer()
        live._announcer = announcer
        try:
            await work(async_session_maker, announcer.pending.clear)
        finally:
            live._announcer = None
        return set(announcer.pending)
    return _run(go())


def test_a_save_through_the_orm_is_noticed_after_the_commit_only():
    from app.models.device import Device

    async def work(maker, forget):
        from app.core import live
        async with maker() as db:
            db.add(Device(hostname=_name(), ip_address="10.0.0.1"))
            await db.flush()
            assert not live._announcer.pending
            await db.commit()
    assert _noticed(work) == {"devices"}


def test_a_bulk_update_is_noticed():
    """What the collector's loops use: execute(update(Model), rows)"""
    from app.models.device import Device
    from app.models.link import RawLink

    async def work(maker, forget):
        async with maker() as db:
            device = Device(hostname=_name(), ip_address="10.0.0.2")
            db.add(device)
            await db.flush()
            await db.execute(insert(RawLink), [{"local_device_id": device.id, "remote_hostname": "x"}])
            await db.commit()
            forget()
            await db.execute(update(Device), [{"id": device.id, "status": "offline"}])
            await db.commit()
    assert _noticed(work) == {"devices"}


def test_sql_written_out_is_noticed():
    """The collector says this way that it is alive (app/core/lease.py)"""
    from app.core.lease import Lease

    async def work(maker, forget):
        from app.core import live
        lease = Lease(_name("lease"), "one", ttl_seconds=30)
        for step in (lease.acquire, lease.acquire, lease.release):
            forget()
            await step()
            assert live._announcer.pending == {"collector"}, step
    assert _noticed(work) == {"collector"}


def test_nothing_is_said_about_a_rollback_or_a_change_that_is_none():
    from app.models.device import Device

    async def work(maker, forget):
        async with maker() as db:
            device = Device(hostname=_name(), ip_address="10.0.0.3", status="managed")
            db.add(device)
            await db.commit()
            forget()
            device.status = "managed"
            await db.commit()
            device.status = "offline"
            await db.flush()
            await db.rollback()
            await db.commit()
    assert _noticed(work) == set()


def test_a_failed_savepoint_does_not_swallow_the_rest():
    from app.models.device import Device

    async def work(maker, forget):
        async with maker() as db:
            db.add(Device(hostname=_name(), ip_address="10.0.0.4"))
            await db.flush()
            inner = await db.begin_nested()
            await inner.rollback()
            await db.commit()
    assert _noticed(work) == {"devices"}


def test_logging_in_wakes_nobody_but_the_account_list():
    async def work(maker, forget):
        from app.core import auth
        async with maker() as db:
            user, _ = await auth.create_local_user(db, _name("u"), "Test-password-123", "viewer")
            forget()
            token = await auth.start_session(db, user, "127.0.0.1", "tests")
            assert await auth.session_principal(db, token)
    assert _noticed(work) == {"accounts"}


def test_two_processes_announcing_at_once_lose_nothing():
    """The row of a new topic is created by whoever comes first"""
    async def go():
        from app.core import live
        from app.db.database import init_db
        await init_db()
        before = await _seqs()
        ours = [live.Announcer() for _ in range(4)]
        for announcer in ours:
            announcer.touch(["alerts", "devices", "links"])
        for _ in range(20):
            if all(await asyncio.gather(*(a.write() for a in ours))):
                break
        assert not any(a.pending for a in ours)
        after = await _seqs()
        return {t: after[t] - before.get(t, 0) for t in ("alerts", "devices", "links")}
    assert _run(go()) == {"alerts": 4, "devices": 4, "links": 4}


# --------------------------------------------------- the server, for real

class Server:
    PASSWORD = "Test-password-123"

    def __init__(self, tmp: Path):
        self.port = _free_tcp_port()
        self.log = tmp / "server.log"
        env = {**os.environ, "PYTHONPATH": str(ROOT)}
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1",
             "--port", str(self.port)],
            cwd=ROOT, env=env, stdout=self.log.open("w"), stderr=subprocess.STDOUT)
        _wait_until_listening(self.port, self.proc, self.log)
        self.url = f"http://127.0.0.1:{self.port}"

    @contextlib.contextmanager
    def client(self, role="viewer"):
        import httpx

        async def account():
            from app.core import auth
            from app.db.database import async_session_maker
            async with async_session_maker() as db:
                name = _name(role)
                await auth.create_local_user(db, name, self.PASSWORD, role)
                return name
        name = _run(account())
        with httpx.Client(base_url=self.url, headers={"X-Requested-With": "tests"}, timeout=30) as client:
            answer = client.post("/api/v1/auth/login", json={"username": name, "password": self.PASSWORD})
            assert answer.status_code == 200, answer.text
            client.username = name  # type: ignore[attr-defined]
            yield client


@pytest.fixture(scope="module")
def server(tmp_path_factory):
    from app.db.database import init_db
    _run(init_db())
    s = Server(tmp_path_factory.mktemp("live"))
    yield s
    s.proc.terminate()
    s.proc.wait(20)


def _events(response):
    """(name, data) of each event, as they arrive"""
    name = "message"
    for line in response.iter_lines():
        if line.startswith("event: "):
            name = line[7:]
        elif line.startswith("data: "):
            yield name, json.loads(line[6:])
            name = "message"


def _until(events, wanted, seconds=8.0):
    """Read until an event names this topic; how long that took"""
    started = time.monotonic()
    for name, data in events:
        assert time.monotonic() - started < seconds, f"nothing about {wanted}"
        if name == "message" and wanted in data:
            return time.monotonic() - started
    raise AssertionError("the stream ended")


async def _as_the_collector(work):
    """Do this in a process that announces, as app/collector.py does"""
    from app.core import live
    from app.db.database import async_session_maker
    await live.start_announcing()
    try:
        async with async_session_maker() as db:
            await work(db)
            await db.commit()
    finally:
        await live.stop_announcing()


def test_a_page_hears_what_another_process_saved(server):
    from app.models.device import Device

    async def new_device(db):
        db.add(Device(hostname=_name(), ip_address="10.0.0.9"))

    with server.client() as client, client.stream("GET", "/api/v1/live") as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        assert response.headers["x-accel-buffering"] == "no"
        events = _events(response)
        name, hello = next(events)
        assert name == "hello"
        assert not set(hello["topics"]) & {"accounts", "audit", "system", "notify"}
        _run(_as_the_collector(new_device))
        assert _until(events, "devices") < 4


def test_a_page_hears_what_another_page_saved(server):
    with server.client("operator") as client, client.stream("GET", "/api/v1/live") as response:
        events = _events(response)
        next(events)
        with server.client("operator") as other:
            answer = other.post("/api/v1/groups", json={"name": _name("group")})
            assert answer.status_code < 300, answer.text
        assert _until(events, "groups") < 4


def test_only_an_administrator_hears_about_accounts(server):
    with server.client("admin") as admin, admin.stream("GET", "/api/v1/live") as response:
        events = _events(response)
        next(events)
        with server.client("viewer"):       # a login writes the users table
            pass
        assert _until(events, "accounts") < 4


def test_the_stream_needs_a_session(server):
    import httpx
    assert httpx.get(server.url + "/api/v1/live").status_code == 401


def test_a_page_that_refreshes_itself_does_not_keep_the_session_alive(server):
    from datetime import timedelta

    from app.core.clock import utcnow
    from app.db.database import async_session_maker
    from app.models.admin import User, UserSession

    async def seen(name, set_to=None):
        async with async_session_maker() as db:
            row = (await db.execute(select(UserSession).join(User, User.id == UserSession.user_id)
                                    .where(User.username == name))).scalar_one()
            if set_to is not None:
                row.last_seen_at = set_to
                await db.commit()
            return row.last_seen_at

    with server.client() as client:
        earlier = utcnow() - timedelta(minutes=30)
        _run(seen(client.username, earlier))
        assert client.get("/api/v1/devices", headers={"X-Background": "1"}).status_code == 200
        assert abs((_run(seen(client.username)) - earlier).total_seconds()) < 1
        assert client.get("/api/v1/devices").status_code == 200
        assert (utcnow() - _run(seen(client.username))).total_seconds() < 30


@pytest.mark.parametrize("number", [signal.SIGTERM, signal.SIGINT])
def test_a_restart_does_not_wait_for_the_open_pages(tmp_path, number):
    """uvicorn waits for every response; a stream has to end by itself"""
    from app.db.database import init_db
    _run(init_db())
    s = Server(tmp_path)
    try:
        with s.client() as client, client.stream("GET", "/api/v1/live") as response:
            events = _events(response)
            next(events)
            started = time.monotonic()
            s.proc.send_signal(number)
            assert list(events) == []       # ended, not broken off
            s.proc.wait(10)
        assert time.monotonic() - started < 8
        assert "Traceback" not in s.log.read_text()
    finally:
        s.proc.kill()


# The collector as systemd runs it, except for the port: the agent of the
# tests is not on 161 (tests/conftest.py, collector_process)
COLLECTOR = """
import asyncio, functools, sys
import app.core.snmp_pool as pool
from app.core.snmp_collector import SNMPCollector
pool.SNMPCollector = functools.partial(SNMPCollector, port=int(sys.argv[1]))
import app.collector
asyncio.run(app.collector.main())
"""


def test_a_page_hears_what_the_collector_found(server, snmp_agent, tmp_path):
    """The whole way: a switch answers, the page is told, and asks for the map"""
    from sqlalchemy import delete, select

    from app.db.database import async_session_maker
    from app.models.device import Device, DeviceStatus

    name = _name("switch")

    async def add():
        async with async_session_maker() as db:
            db.add(Device(hostname=name, ip_address="127.0.0.1", snmp_community="public",
                          status=DeviceStatus.UNKNOWN, auto_discover=False))
            await db.commit()

    async def remove():
        async with async_session_maker() as db:
            for device in (await db.execute(select(Device).where(Device.ip_address == "127.0.0.1"))).scalars():
                await db.delete(device)
            await db.execute(delete(Device).where(Device.hostname == name))
            await db.commit()

    _run(add())
    log = (tmp_path / "collector.log").open("w")
    env = {**os.environ, "PYTHONPATH": str(ROOT), "COLLECTOR_INTERVAL": "20", "COLLECTOR_FAST_INTERVAL": "5",
           "TRAP_ENABLED": "false"}
    collector = None
    try:
        with server.client() as client, client.stream("GET", "/api/v1/live") as response:
            events = _events(response)
            assert next(events)[0] == "hello"
            collector = subprocess.Popen([sys.executable, "-c", COLLECTOR, str(snmp_agent[1])], cwd=ROOT, env=env,
                                         stdout=log, stderr=subprocess.STDOUT)
            told, started = set(), time.monotonic()
            for kind, data in events:
                assert time.monotonic() - started < 25, (told, (tmp_path / "collector.log").read_text()[-3000:])
                if kind == "message":
                    told |= set(data)
                if {"devices", "links", "collector"} <= told:
                    break
            shown = client.get("/api/v1/topology?view=full").json()
        assert [n["status"] for n in shown["nodes"] if n["hostname"].startswith(("switch", "sim-local"))] == ["managed"]
    finally:
        if collector:
            collector.terminate()
            collector.wait(20)
        log.close()
        _run(remove())
