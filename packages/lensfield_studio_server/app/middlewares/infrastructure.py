"""Lifecycle entry points for Redis, MySQL and RabbitMQ integrations."""
from contextlib import AsyncExitStack, asynccontextmanager
from collections.abc import AsyncIterator
from fastapi import FastAPI


@asynccontextmanager
async def redis_resource(app: FastAPI) -> AsyncIterator[None]:
    yield


@asynccontextmanager
async def mysql_resource(app: FastAPI) -> AsyncIterator[None]:
    yield


@asynccontextmanager
async def rabbitmq_resource(app: FastAPI) -> AsyncIterator[None]:
    yield


@asynccontextmanager
async def infrastructure_lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with AsyncExitStack() as stack:
        await stack.enter_async_context(redis_resource(app))
        await stack.enter_async_context(mysql_resource(app))
        await stack.enter_async_context(rabbitmq_resource(app))
        yield
