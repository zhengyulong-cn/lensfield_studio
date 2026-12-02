import uvicorn

from app.middlewares.application import create_app
from app.config import get_settings
from app.middlewares.logging_config import logging_config

app = create_app()


if __name__ == "__main__":
    settings = get_settings()
    uvicorn.run("main:app", host=settings.host, port=settings.port, reload=settings.reload, log_config=logging_config(settings.log_level))
