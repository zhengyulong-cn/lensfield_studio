import logging
import asyncio
from contextlib import asynccontextmanager
from collections.abc import AsyncIterator
from fastapi import FastAPI
from app.config import get_settings
from app.middlewares.exceptions import register_exception_handlers
from app.middlewares.auth import SessionMiddleware
from app.middlewares.infrastructure import infrastructure_lifespan
from app.middlewares.logging_config import configure_logging
from app.services.data_provider import DataProvider
from app.routers.router import router as api_router
from app.services.realtime import RealtimeService
from app.services.alerts import AlertService
from app.services.sync_jobs import SyncJobs
from starlette.concurrency import run_in_threadpool

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    logger.info("Starting application")
    async with infrastructure_lifespan(app):
        app.state.data_provider = DataProvider()
        app.state.instrument_sync_lock = asyncio.Lock()
        app.state.sync_jobs = SyncJobs()
        app.state.realtime = RealtimeService(app.state.mysql_session_factory, app.state.redis)
        app.state.alerts = AlertService(app.state.realtime)
        try:
            await app.state.alerts.start()
            await app.state.realtime.start()
            yield
        finally:
            await app.state.sync_jobs.close()
            await app.state.alerts.close()
            await app.state.realtime.close()
            await run_in_threadpool(app.state.data_provider.close)
            logger.info("Stopping application")


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)
    app = FastAPI(title=settings.app_name, lifespan=lifespan)
    app.add_middleware(SessionMiddleware, settings=settings)
    register_exception_handlers(app)
    app.include_router(api_router)

    @app.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return app
