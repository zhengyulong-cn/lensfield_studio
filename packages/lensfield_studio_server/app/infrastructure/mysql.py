"""MySQL connection pool and request-scoped sessions."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy import URL, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.config import Settings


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


@asynccontextmanager
async def mysql_resource(settings: Settings) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    engine = create_mysql_engine(settings)
    try:
        async with engine.connect() as connection:
            await connection.execute(text("SELECT 1"))
        yield async_sessionmaker(engine, expire_on_commit=False)
    finally:
        await engine.dispose()
