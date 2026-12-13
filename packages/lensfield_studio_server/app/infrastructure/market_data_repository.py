"""Queries that combine the instrument catalogue and stored 5-minute bars."""

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.future_instrument_repository import future_instruments
from app.infrastructure.kline_repository import klines


async def list_contracts(session: AsyncSession):
    # Aggregate on the K-line primary key prefix before joining catalogue metadata.
    bars = klines.c
    stats = (
        select(
            bars.exchange,
            bars.contract,
            func.count().label("count"),
            func.min(bars.date_time).label("first"),
            func.max(bars.date_time).label("last"),
        )
        .where(bars.source == "tqsdk")
        .group_by(bars.exchange, bars.contract)
        .subquery()
    )
    instrument = future_instruments.c
    query = (
        select(
            stats,
            instrument.realtime_enabled,
            instrument.contract_name,
            instrument.price_tick,
            instrument.tick_value,
        )
        .outerjoin(
            future_instruments,
            (stats.c.exchange == instrument.exchange) & (stats.c.contract == instrument.contract),
        )
        .order_by(stats.c.exchange, stats.c.contract)
    )
    return (await session.execute(query)).mappings().all()


def _has_history():
    # MySQL turns EXISTS into a LooseScan over the full history here. A scalar
    # lookup stops after the first primary-key match for each enabled instrument.
    return (
        select(1)
        .where(
            klines.c.source == "tqsdk",
            klines.c.exchange == future_instruments.c.exchange,
            klines.c.contract == future_instruments.c.contract,
        )
        .limit(1)
        .scalar_subquery()
        .is_not(None)
    )


async def list_realtime_contracts(session: AsyncSession):
    instrument = future_instruments.c
    query = select(instrument.exchange, instrument.contract).where(
        instrument.realtime_enabled.is_(True),
        _has_history(),
    )
    return (await session.execute(query)).all()


async def instrument_has_history(session: AsyncSession, exchange: str, contract: str) -> bool | None:
    """None indicates that the instrument itself is missing."""
    query = select(_has_history()).select_from(future_instruments).where(
        future_instruments.c.exchange == exchange,
        future_instruments.c.contract == contract,
    )
    return (await session.execute(query)).scalar_one_or_none()


async def update_realtime_setting(
    session: AsyncSession, exchange: str, contract: str, enabled: bool,
) -> None:
    statement = update(future_instruments).where(
        future_instruments.c.exchange == exchange,
        future_instruments.c.contract == contract,
    ).values(realtime_enabled=enabled)
    await session.execute(statement)
