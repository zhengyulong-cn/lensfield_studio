"""Manual positions and browser-generated alerts. All wall times are Beijing time."""

from sqlalchemy import (
    JSON, BigInteger, Boolean, Column, DateTime, ForeignKey, Integer, Numeric,
    String, Table, UniqueConstraint, select,
)

from app.infrastructure.future_instrument_repository import future_instruments
from app.infrastructure.kline_repository import metadata

positions = Table(
    "position_monitors", metadata,
    Column("id", Integer, primary_key=True),
    Column("exchange", String(32), nullable=False),
    Column("contract", String(95), nullable=False),
    Column("direction", String(5), nullable=False),
    Column("lots", Integer, nullable=False),
    Column("open_time", DateTime, nullable=False),
    Column("cost", Numeric(20, 2), nullable=False),
    Column("stop_price", Numeric(20, 2), nullable=False),
    Column("conditions", JSON, nullable=False),
    Column("days", Integer, nullable=False),
    Column("frequency", String(6), nullable=False),
    Column("popup", Boolean, nullable=False),
    Column("sound", Boolean, nullable=False),
    Column("enabled", Boolean, nullable=False),
    Column("expires_at", DateTime, nullable=False),
    Column("closed_at", DateTime),
    Column("revision", Integer, nullable=False, default=1),
)

alerts = Table(
    "position_alerts", metadata,
    Column("id", Integer, primary_key=True),
    Column("position_id", ForeignKey("position_monitors.id"), nullable=False),
    Column("exchange", String(32), nullable=False),
    Column("contract", String(95), nullable=False),
    Column("direction", String(5), nullable=False),
    Column("triggered_at", DateTime, nullable=False),
    Column("kind", String(16), nullable=False),
    Column("bar_time", BigInteger, nullable=False),
    Column("price", Numeric(20, 2), nullable=False),
    Column("reason", String(255), nullable=False),
    UniqueConstraint("position_id", "kind", "bar_time", name="uq_position_alert_bar"),
)


def position_query():
    instrument = future_instruments.c
    return select(positions, instrument.price_tick, instrument.tick_value).select_from(
        positions.outerjoin(
            future_instruments,
            (positions.c.exchange == instrument.exchange) & (positions.c.contract == instrument.contract),
        )
    )
