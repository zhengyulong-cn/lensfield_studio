"""Tables and persistence operations for named watchlists."""

from sqlalchemy import JSON, Column, Integer, String, Table, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.kline_repository import metadata

watchlists = Table(
    "watchlists", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("name", String(100), nullable=False, unique=True),
    Column("symbols", JSON, nullable=False),
)


async def get_lists(session: AsyncSession) -> list[dict]:
    lists = (await session.execute(select(watchlists).order_by(watchlists.c.id))).mappings().all()
    return [dict(row) for row in lists]


async def exists(session: AsyncSession, list_id: int) -> bool:
    return (await session.execute(select(watchlists.c.id).where(watchlists.c.id == list_id))).scalar_one_or_none() is not None


async def get_selected_symbols(session: AsyncSession, list_ids: list[int]) -> list[str]:
    rows = (await session.execute(select(watchlists.c.symbols).where(watchlists.c.id.in_(list_ids)))).scalars().all()
    return sorted({symbol for symbols in rows for symbol in (symbols or [])})


async def get_watchlist_symbols(session: AsyncSession, list_id: int) -> list[str] | None:
    row = (await session.execute(select(watchlists.c.symbols).where(watchlists.c.id == list_id))).scalar_one_or_none()
    return None if row is None else list(row or [])
