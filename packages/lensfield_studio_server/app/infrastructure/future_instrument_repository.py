"""Persist the latest synchronized futures instrument catalogue."""

from typing import Any

from sqlalchemy import Boolean, Column, Numeric, String, Table, case, func, select, text, update
from sqlalchemy.dialects.mysql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.kline_repository import metadata

future_instruments = Table(
    "future_instruments", metadata,
    Column("exchange", String(32), primary_key=True),
    Column("contract", String(95), primary_key=True),
    Column("contract_name", String(255), nullable=False),
    Column("active", Boolean, nullable=False, default=True),
    Column("realtime_enabled", Boolean, nullable=False, server_default=text("0")),
    Column("price_tick", Numeric(30, 2), nullable=True),
    Column("tick_value", Numeric(30, 2), nullable=True),
)


async def list_instruments(session: AsyncSession) -> list[dict]:
    query = select(future_instruments.c.exchange, future_instruments.c.contract, future_instruments.c.contract_name, future_instruments.c.price_tick, future_instruments.c.tick_value).where(future_instruments.c.active.is_(True)).order_by(future_instruments.c.exchange, future_instruments.c.contract)
    return [{"exchange": row["exchange"], "contract": row["contract"], "contractName": row["contract_name"], "price_tick": row["price_tick"], "tick_value": row["tick_value"]} for row in (await session.execute(query)).mappings()]


async def replace_active_instruments(session: AsyncSession, instruments: list[dict[str, Any]]) -> None:
    if not instruments:
        raise ValueError("天勤返回空合约列表，保留原有数据")
    await session.execute(update(future_instruments).values(active=False))
    for offset in range(0, len(instruments), 500):
        rows = [{"exchange": item["exchange"], "contract": item["contract"], "contract_name": item["contractName"], "price_tick": item["price_tick"], "tick_value": item["tick_value"], "active": True} for item in instruments[offset:offset + 500]]
        statement = insert(future_instruments).values(rows)
        await session.execute(statement.on_duplicate_key_update(contract_name=statement.inserted.contract_name,
            tick_value=case(
                (statement.inserted.price_tick.is_(None), future_instruments.c.tick_value),
                else_=statement.inserted.tick_value,
            ),
            price_tick=func.coalesce(statement.inserted.price_tick, future_instruments.c.price_tick), active=True))
