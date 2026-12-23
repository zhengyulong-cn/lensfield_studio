from datetime import datetime

from sqlalchemy import (
    Boolean, Column, DateTime, Integer, Numeric, String, Table, UniqueConstraint,
    insert, inspect, select, update,
)

from app.infrastructure.kline_repository import BEIJING, metadata

rules = Table(
    "alert_rules", metadata,
    Column("id", Integer, primary_key=True),
    Column("revision", Integer, nullable=False, server_default="0"),
    Column("enabled", Boolean, nullable=False, server_default="1"),
    Column("exchange", String(32), nullable=False),
    Column("contract", String(95), nullable=False),
    Column("kind", String(24), nullable=False),
    Column("period", Integer),
    Column("price", Numeric(20, 2)),
    Column("direction", String(8)),
    Column("cost", Numeric(20, 2)),
    Column("frequency", String(8), nullable=False),
    Column("days", Integer, nullable=False),
    Column("created_at", DateTime, nullable=False),
    Column("expires_at", DateTime, nullable=False),
    Column("triggered", Boolean, nullable=False, default=False),
    sqlite_autoincrement=True,
)

logs = Table(
    "alert_logs", metadata,
    Column("id", Integer, primary_key=True),
    Column("rule_id", Integer, nullable=False),
    Column("exchange", String(32), nullable=False),
    Column("contract", String(95), nullable=False),
    Column("kind", String(24), nullable=False),
    Column("condition", String(16), nullable=False),
    Column("bucket", String(32), nullable=False),
    Column("price", Numeric(20, 2), nullable=False),
    Column("reason", String(180), nullable=False),
    Column("time", DateTime, nullable=False),
    UniqueConstraint("rule_id", "condition", "bucket", name="uq_alert_trigger"),
)


def ensure_rule_columns(connection):
    columns = {column["name"] for column in inspect(connection).get_columns(rules.name)}
    if "revision" not in columns:
        connection.exec_driver_sql("ALTER TABLE alert_rules ADD COLUMN revision INTEGER NOT NULL DEFAULT 0")
    if "enabled" not in columns:
        connection.exec_driver_sql("ALTER TABLE alert_rules ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT 1")


def now():
    return datetime.now(BEIJING).replace(tzinfo=None)


def active_rules():
    return select(rules).where(
        rules.c.enabled.is_(True), rules.c.triggered.is_(False), rules.c.expires_at > now(),
    )


async def record(session, rule, condition, bucket, price, reason, time):
    key = dict(rule_id=rule["id"], condition=condition, bucket=bucket)
    active = await session.scalar(
        active_rules().with_only_columns(rules.c.id).where(
            rules.c.id == rule["id"], rules.c.revision == rule["revision"],
        ).with_for_update()
    )
    if not active:
        return False
    existing = await session.scalar(select(logs.c.id).filter_by(**key))
    if existing:
        return False
    await session.execute(insert(logs).values(
        **key, exchange=rule["exchange"], contract=rule["contract"], kind=rule["kind"],
        price=price, reason=reason, time=time,
    ))
    if rule["frequency"] == "once":
        await session.execute(update(rules).where(rules.c.id == active).values(triggered=True))
    await session.commit()
    return True
