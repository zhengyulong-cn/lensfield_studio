"""FastAPI dependencies for infrastructure resources."""

from collections.abc import AsyncIterator

from fastapi import Request
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession


async def get_mysql_session(request: Request) -> AsyncIterator[AsyncSession]:
    async with request.app.state.mysql_session_factory() as session:
        yield session


def get_redis(request: Request) -> Redis:
    return request.app.state.redis
