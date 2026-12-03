"""Lifecycle entry points for Redis, MySQL and RabbitMQ integrations."""
from contextlib import AsyncExitStack, asynccontextmanager
from collections.abc import AsyncIterator
from fastapi import FastAPI
from app.config import get_settings
from app.infrastructure.mysql import mysql_resource
from app.infrastructure.redis import redis_resource


@asynccontextmanager
async def rabbitmq_resource(app: FastAPI) -> AsyncIterator[None]:
    yield


@asynccontextmanager
async def infrastructure_lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with AsyncExitStack() as stack:
        settings = get_settings()
        app.state.mysql_session_factory = await stack.enter_async_context(mysql_resource(settings))
        app.state.redis = await stack.enter_async_context(redis_resource(settings))
        await stack.enter_async_context(rabbitmq_resource(app))
        yield
