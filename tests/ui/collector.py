"""
The other process of the browser tests: what the collector is to a real page.

It writes to the database the application under test reads, and announces it
the way app/collector.py does - so a test can take a switch down and see
what an open page makes of it. One JSON request per change:

    {"do": "reset"}                                    the network below
    {"do": "set", "table": "devices", "where": {"hostname": "acc-01"},
     "values": {"status": "offline"}}
    {"do": "add", "table": "alerts", "values": {...}}  -> {"id": 7}
    {"do": "delete", "table": "devices", "where": {...}}
    {"do": "quiet"}      stop announcing, as a collector from before it could
    {"do": "loud"}

usage: collector.py PORT     (DATABASE_URL in the environment)
"""
import asyncio
import json
import sys
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from sqlalchemy import delete, select, update  # noqa: E402

from app.core import auth, live  # noqa: E402
from app.core.clock import utcnow  # noqa: E402
from app.db.database import Base, async_session_maker, init_db  # noqa: E402
from app.models.admin import User  # noqa: E402
from app.models.alert import Alert, AlertHistory, AlertProfile  # noqa: E402
from app.models.device import Device  # noqa: E402
from app.models.group import DeviceGroup, DeviceGroupMember  # noqa: E402
from app.models.link import MergedLink, RawLink  # noqa: E402

PASSWORD = "Test-password-123"
MODELS = {m.class_.__tablename__: m.class_ for m in Base.registry.mappers}

#        name       type            up         ip           cpu   memory
NETWORK = [
    ("core-01", "core",         None,      "10.0.0.1",  21.0, 40.0),
    ("fw-01",   "firewall",     "core-01", "10.0.0.2",  35.0, 52.0),
    ("dist-01", "distribution", "core-01", "10.0.1.1",  12.0, 33.0),
    ("dist-02", "distribution", "core-01", "10.0.1.2",  14.0, 35.0),
    ("acc-01",  "access",       "dist-01", "10.0.2.1",   8.0, 28.0),
    ("acc-02",  "access",       "dist-01", "10.0.2.2",   9.0, 29.0),
    ("acc-03",  "access",       "dist-02", "10.0.2.3",  74.0, 30.0),
    ("ap-01",   "ap",           "acc-01",  "10.0.3.1",  None, None),
]


async def reset(db):
    for table in reversed(Base.metadata.sorted_tables):
        if table.name not in ("users", "user_sessions", "live_topics", "system_settings"):
            await db.execute(delete(MODELS[table.name]))
    now = utcnow()
    db.add(AlertProfile(id=1, name="default", description="", is_default=True, thresholds={
        "cpu_warning": 70, "cpu_critical": 90, "memory_warning": 70, "memory_critical": 90}))
    ids = {}
    for number, (name, kind, up, ip, cpu, memory) in enumerate(NETWORK, 1):
        ids[name] = number
        db.add(Device(id=number, hostname=name, ip_address=ip, vendor="cisco_ios", model="C9300",
                      firmware_version="17.9", device_type=kind, snmp_community="public",
                      status="managed", cpu_percent=cpu, memory_percent=memory, uptime_seconds=86400,
                      parent_device_id=ids.get(up), alert_profile_id=1, last_seen=now))
        await db.flush()
    for number, (name, _, up, *_rest) in enumerate([n for n in NETWORK if n[2]], 1):
        db.add(RawLink(id=number, local_device_id=ids[up], local_port=f"Gi1/0/{number}",
                       remote_hostname=name, remote_port="Gi0/1", protocol="lldp",
                       bandwidth_mbps=1000, oper_status=1))
        db.add(MergedLink(id=number, device_a_id=ids[up], device_b_id=ids[name],
                          total_bandwidth_mbps=1000, current_in_bps=10_000_000 * number, current_out_bps=5_000_000,
                          utilization_in_percent=float(number), utilization_out_percent=0.5, last_updated=now,
                          port_pairs=[{"a": f"Gi1/0/{number}", "b": "Gi0/1", "bandwidth_mbps": 1000}]))
    db.add(DeviceGroup(id=1, name="Building A", description="First floor", color="#2dd4bf", display_order=1))
    db.add(DeviceGroup(id=2, name="Building B", description="", color="#f59e0b", display_order=2))
    await db.flush()
    for name, group in (("dist-01", 1), ("acc-01", 1), ("acc-02", 1), ("dist-02", 2), ("acc-03", 2)):
        db.add(DeviceGroupMember(device_id=ids[name], group_id=group))
    db.add(Alert(id=1, device_id=ids["acc-03"], alert_type="cpu_high", severity="warning",
                 message="acc-03 CPU 74.0%", current_value=74.0, threshold_value=70.0,
                 is_active=True, triggered_at=now - timedelta(minutes=5)))
    await db.flush()
    db.add(AlertHistory(alert_id=1, event_type="triggered", event_time=now - timedelta(minutes=5), details={}))


def _where(model, where):
    return [getattr(model, key) == value for key, value in where.items()]


async def handle(ask):
    do = ask["do"]
    if do == "quiet":
        await live.stop_announcing()
        return {}
    if do == "loud":
        await live.start_announcing()
        return {}
    async with async_session_maker() as db:
        answer = {}
        if do == "reset":
            await reset(db)
        else:
            model = MODELS[ask["table"]]
            values = dict(ask.get("values", {}))
            for key, value in values.items():
                if isinstance(value, dict) and set(value) == {"ago"}:
                    values[key] = utcnow() - timedelta(seconds=value["ago"])
            if do == "set":
                await db.execute(update(model).where(*_where(model, ask["where"])).values(**values)
                                 .execution_options(synchronize_session=False))
            elif do == "add":
                row = model(**values)
                db.add(row)
                await db.flush()
                answer = {"id": getattr(row, "id", None)}
            elif do == "delete":
                await db.execute(delete(model).where(*_where(model, ask["where"]))
                                 .execution_options(synchronize_session=False))
            elif do == "get":
                rows = (await db.execute(select(model).where(*_where(model, ask["where"])))).scalars().all()
                answer = {"rows": [{c.key: str(getattr(r, c.key)) if getattr(r, c.key) is not None else None
                                    for c in model.__table__.columns} for r in rows]}
        await db.commit()
        return answer


async def connection(reader, writer):
    try:
        head = await reader.readuntil(b"\r\n\r\n")
        length = next(int(line.split(b":")[1]) for line in head.lower().split(b"\r\n") if line.startswith(b"content-length"))
        try:
            status, answer = "200 OK", await handle(json.loads(await reader.readexactly(length)))
        except Exception as e:  # the test shows it
            status, answer = "500 Failed", {"error": f"{type(e).__name__}: {e}"}
        body = json.dumps(answer).encode()
        writer.write(f"HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {len(body)}\r\n"
                     "Connection: close\r\n\r\n".encode() + body)
        await writer.drain()
    finally:
        writer.close()


async def main(port):
    await init_db()
    async with async_session_maker() as db:
        for role in ("admin", "operator", "viewer"):
            if not (await db.execute(select(User).where(User.username == role))).scalar():
                await auth.create_local_user(db, role, PASSWORD, role)
    await handle({"do": "reset"})
    await live.start_announcing()
    server = await asyncio.start_server(connection, "127.0.0.1", port)
    print("ready", flush=True)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main(int(sys.argv[1])))
