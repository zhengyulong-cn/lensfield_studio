"""Persist the latest synchronized futures instrument catalogue."""

from sqlalchemy import Boolean, Column, String, Table, select, text, update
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
)


async def list_instruments(session: AsyncSession) -> list[dict]:
    query = select(future_instruments.c.exchange, future_instruments.c.contract, future_instruments.c.contract_name).where(future_instruments.c.active.is_(True)).order_by(future_instruments.c.exchange, future_instruments.c.contract)
    return [{"exchange": row["exchange"], "contract": row["contract"], "contractName": row["contract_name"]} for row in (await session.execute(query)).mappings()]


async def replace_active_instruments(session: AsyncSession, instruments: list[dict[str, str]]) -> None:
    if not instruments:
        raise ValueError("天勤返回空合约列表，保留原有数据")
    await session.execute(update(future_instruments).values(active=False))
    for offset in range(0, len(instruments), 500):
        rows = [{"exchange": item["exchange"], "contract": item["contract"], "contract_name": item["contractName"], "active": True} for item in instruments[offset:offset + 500]]
        statement = insert(future_instruments).values(rows)
        await session.execute(statement.on_duplicate_key_update(contract_name=statement.inserted.contract_name, active=True))
