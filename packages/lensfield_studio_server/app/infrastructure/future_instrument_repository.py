"""Persist the latest synchronized futures instrument catalogue."""

from sqlalchemy import Boolean, Column, String, Table, select, update
from sqlalchemy.dialects.mysql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.kline_repository import metadata

future_instruments = Table(
    "future_instruments", metadata,
    Column("symbol", String(128), primary_key=True),
    Column("exchange", String(32), nullable=False),
    Column("contract", String(95), nullable=False),
    Column("name", String(255), nullable=False),
    Column("active", Boolean, nullable=False, default=True),
)


async def list_instruments(session: AsyncSession) -> list[dict]:
    query = select(future_instruments.c.symbol, future_instruments.c.exchange, future_instruments.c.contract, future_instruments.c.name).where(future_instruments.c.active.is_(True)).order_by(future_instruments.c.symbol)
    return [dict(row) for row in (await session.execute(query)).mappings()]


async def replace_active_instruments(session: AsyncSession, instruments: list[dict[str, str]]) -> None:
    if not instruments:
        raise ValueError("天勤返回空合约列表，保留原有数据")
    await session.execute(update(future_instruments).values(active=False))
    for offset in range(0, len(instruments), 500):
        rows = [{**item, "active": True} for item in instruments[offset:offset + 500]]
        statement = insert(future_instruments).values(rows)
        await session.execute(statement.on_duplicate_key_update(exchange=statement.inserted.exchange, contract=statement.inserted.contract, name=statement.inserted.name, active=True))
