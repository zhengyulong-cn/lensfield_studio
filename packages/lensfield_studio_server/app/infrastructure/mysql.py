"""MySQL connection pool and request-scoped sessions."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy import URL, Connection
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.config import Settings
from app.infrastructure.kline_repository import metadata


def create_mysql_engine(settings: Settings) -> AsyncEngine:
    url = URL.create(
        "mysql+asyncmy",
        username=settings.mysql_user,
        password=settings.mysql_password.get_secret_value(),
        host=settings.mysql_host,
        port=settings.mysql_port,
        database=settings.mysql_database,
        query={"charset": "utf8mb4"},
    )
    return create_async_engine(url, pool_pre_ping=True, pool_recycle=1800)


def create_tables(connection: Connection) -> None:
    # Register all tables even when running the standalone database initializer.
    from app.infrastructure import alert_repository, future_instrument_repository, trade_repository, watchlist_repository

    metadata.create_all(connection)
    alert_repository.ensure_rule_revision(connection)


@asynccontextmanager
async def mysql_resource(settings: Settings) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    engine = create_mysql_engine(settings)
    try:
        async with engine.begin() as connection:
            await connection.run_sync(create_tables)
        yield async_sessionmaker(engine, expire_on_commit=False)
    finally:
        await engine.dispose()
