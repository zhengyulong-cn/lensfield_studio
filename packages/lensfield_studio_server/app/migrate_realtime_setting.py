"""Add the realtime collection setting to an existing instrument table."""

import asyncio

from sqlalchemy import text

from app.config import get_settings
from app.infrastructure.mysql import create_mysql_engine


async def main():
    engine = create_mysql_engine(get_settings())
    try:
        async with engine.begin() as connection:
            result = await connection.execute(
                text("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = :table AND column_name = :column"),
                {"table": "future_instruments", "column": "realtime_enabled"},
            )
            if not result.scalar_one():
                await connection.execute(text("ALTER TABLE future_instruments ADD COLUMN realtime_enabled BOOLEAN NOT NULL DEFAULT FALSE"))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
