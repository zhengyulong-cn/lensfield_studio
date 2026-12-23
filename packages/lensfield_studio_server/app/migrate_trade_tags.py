"""Add tags to existing trade records."""

import asyncio

from sqlalchemy import text

from app.config import get_settings
from app.infrastructure.mysql import create_mysql_engine


async def main():
    engine = create_mysql_engine(get_settings())
    try:
        async with engine.begin() as connection:
            result = await connection.execute(text(
                "SELECT 1 FROM information_schema.columns "
                "WHERE table_schema = DATABASE() AND table_name = 'trade_records' "
                "AND column_name = 'tags'"
            ))
            if result.scalar_one_or_none() is None:
                await connection.execute(text("ALTER TABLE trade_records ADD COLUMN tags JSON NULL"))
            await connection.execute(text("UPDATE trade_records SET tags = JSON_ARRAY() WHERE tags IS NULL"))
            await connection.execute(text("ALTER TABLE trade_records MODIFY COLUMN tags JSON NOT NULL"))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
