"""Redis client lifecycle."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from redis.asyncio import Redis

from app.config import Settings


@asynccontextmanager
async def redis_resource(settings: Settings) -> AsyncIterator[Redis]:
    client = Redis(
        host=settings.redis_host,
        port=settings.redis_port,
        db=settings.redis_db,
        password=settings.redis_password.get_secret_value() if settings.redis_password else None,
        decode_responses=True,
        socket_connect_timeout=5,
        socket_timeout=5,
        health_check_interval=30,
    )
    try:
        await client.ping()
        yield client
    finally:
        await client.aclose()
