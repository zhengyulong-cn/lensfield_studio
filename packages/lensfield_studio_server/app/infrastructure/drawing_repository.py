"""Persist each contract's drawings as a JSON snapshot."""

from sqlalchemy import JSON, Column, String, Table, select
from sqlalchemy.dialects.mysql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.kline_repository import metadata

drawings = Table(
    "chart_drawings", metadata,
    Column("exchange", String(32), primary_key=True),
    Column("contract", String(95), primary_key=True),
    Column("data", JSON, nullable=False),
)


async def load(session: AsyncSession, exchange: str, contract: str) -> list[dict]:
    result = await session.execute(
        select(drawings.c.data).where(
            drawings.c.exchange == exchange, drawings.c.contract == contract,
        )
    )
    return result.scalar_one_or_none() or []


async def save(session: AsyncSession, exchange: str, contract: str, data: list[dict]) -> None:
    statement = insert(drawings).values(exchange=exchange, contract=contract, data=data)
    await session.execute(statement.on_duplicate_key_update(data=statement.inserted.data))
    await session.commit()
