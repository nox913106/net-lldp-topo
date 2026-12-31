"""
What a transaction changed, announced when it commits.

The browser is told *that* something changed (app/core/live.py) and asks the
API it already has for the new state. The hard half of that is not the
telling, it is never forgetting to: the writes happen in two processes - the
collector's inventory loop, its fast loop, its trap receiver, the alert
engine, discovery, and every POST/PUT/DELETE in app/api - and one forgotten
call would be a page that is quietly out of date until somebody presses F5.

So no caller has to remember anything. The session itself notices:

  after_flush        objects added, changed or deleted through the ORM
  do_orm_execute     INSERT/UPDATE/DELETE statements, which is how the bulk
                     writers work (app/core/link_index.py) and which never
                     pass through a flush
  before_commit      sends one NOTIFY per transaction with the topics

NOTIFY is transactional: PostgreSQL delivers it when the commit is durable
and drops it on a rollback, so a listener that reads the database on hearing
it always sees the change it was told about.

Only names of topics travel, never data. What a user may read is decided
where it always was, by the request they make afterwards.
"""
from __future__ import annotations

from typing import Callable, FrozenSet, Iterable, List, Set

from sqlalchemy import event, inspect, text
from sqlalchemy.orm import ORMExecuteState, Session

CHANNEL = "mf_topomon_live"

# table -> topic. A table that is not here is one no page shows on its own:
# raw_links is only visible once it is merged, device_addresses is for matching
# traps, and user_sessions is written by merely looking at a page (but see
# DELETE_TOPIC).
TABLE_TOPIC = {
    "devices": "devices",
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
    "system_settings": "settings",
    "notification_deliveries": "notifications",
}

# Ending a session is news where refreshing its idle timer is not: the stream
# it was watching through has to stop (app/core/live.py), and the accounts page
# shows how many there are.
DELETE_TOPIC = {"user_sessions": "accounts"}

# Changes that are only a new measurement. They arrive all the time - every
# device of the fleet, once per cycle - so they are a topic of their own that
# the stream sends less often than "a device went offline".
METRICS = "metrics"
_MEASUREMENTS = {
    "devices": {"last_seen", "updated_at", "cpu_percent", "memory_percent", "uptime_seconds"},
    "merged_links": {
        "current_in_bps", "current_out_bps", "utilization_in_percent",
        "utilization_out_percent", "port_pairs", "last_updated",
    },
}

ALL_TOPICS: FrozenSet[str] = frozenset(TABLE_TOPIC.values()) | {METRICS}

_PENDING = "live_topics"
_COMMITTED = "live_topics_committed"

# Called after a commit on a database that has no NOTIFY (SQLite), with the
# topics. On PostgreSQL nothing is called here: the news arrives through the
# listener, in this process like in every other one.
_local_listeners: List[Callable[[FrozenSet[str]], None]] = []


class TrackedSession(Session):
    """The session every part of the application uses (app/db/database.py)"""


def mark(session, *topics: str) -> None:
    """
    Announce topics with this transaction, for a write the session cannot see:
    a raw text() statement. `session` may be an AsyncSession.
    """
    session.info.setdefault(_PENDING, set()).update(topics)


def on_local_commit(callback: Callable[[FrozenSet[str]], None]) -> Callable[[], None]:
    """Subscribe to commits made by this process. Returns the unsubscribe."""
    _local_listeners.append(callback)
    return lambda: _local_listeners.remove(callback)


def encode(topics: Iterable[str]) -> str:
    # Sorted, so that two transactions that changed the same things send the
    # same payload
    return ",".join(sorted(topics))


def decode(payload: str) -> Set[str]:
    return {t for t in payload.split(",") if t in ALL_TOPICS}


def _topic_of(obj, only_changed: bool):
    table = getattr(type(obj), "__tablename__", "")
    topic = TABLE_TOPIC.get(table)
    if topic is None or not only_changed or table not in _MEASUREMENTS:
        return topic
    state = inspect(obj)
    changed = {
        attr.key for attr in state.mapper.column_attrs
        if state.attrs[attr.key].history.has_changes()
    }
    if not changed:
        return None
    return METRICS if changed <= _MEASUREMENTS[table] else topic


@event.listens_for(TrackedSession, "after_flush")
def _after_flush(session, _context) -> None:
    topics = {_topic_of(obj, False) for obj in list(session.new) + list(session.deleted)}
    topics |= {
        _topic_of(obj, True) for obj in session.dirty if session.is_modified(obj)
    }
    topics.discard(None)
    if topics:
        mark(session, *topics)


@event.listens_for(TrackedSession, "do_orm_execute")
def _do_orm_execute(state: ORMExecuteState) -> None:
    if not (state.is_insert or state.is_update or state.is_delete):
        return
    table = getattr(state.statement, "table", None)
    name = getattr(table, "name", "")
    topic = TABLE_TOPIC.get(name) or (DELETE_TOPIC.get(name) if state.is_delete else None)
    if topic is not None:
        mark(state.session, topic)


@event.listens_for(TrackedSession, "before_commit")
def _before_commit(session) -> None:
    # The commit would flush anyway, but after this hook - and what is still
    # unflushed is exactly what this transaction is about to announce
    session.flush()
    topics = session.info.pop(_PENDING, None)
    if not topics:
        return
    if session.get_bind().dialect.name == "postgresql":
        session.execute(
            text("SELECT pg_notify(:channel, :topics)"),
            {"channel": CHANNEL, "topics": encode(topics)},
        )
    else:
        session.info[_COMMITTED] = frozenset(topics)


@event.listens_for(TrackedSession, "after_commit")
def _after_commit(session) -> None:
    topics = session.info.pop(_COMMITTED, None)
    if topics:
        for callback in list(_local_listeners):
            callback(topics)


@event.listens_for(TrackedSession, "after_rollback")
def _after_rollback(session) -> None:
    session.info.pop(_PENDING, None)
    session.info.pop(_COMMITTED, None)
