"""Create or update contract tick columns to two decimal places."""

import asyncio

from sqlalchemy import text

from app.config import get_settings
from app.infrastructure.mysql import create_mysql_engine


async def main():
    engine = create_mysql_engine(get_settings())
    try:
        async with engine.begin() as connection:
            for column in ("price_tick", "tick_value"):
                result = await connection.execute(
                    text("SELECT numeric_scale FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = :table AND column_name = :column"),
                    {"table": "future_instruments", "column": column},
                )
                scale = result.scalar_one_or_none()
                if scale is None:
                    await connection.execute(text(f"ALTER TABLE future_instruments ADD COLUMN {column} DECIMAL(30, 2) NULL"))
                elif scale != 2:
                    await connection.execute(text(f"ALTER TABLE future_instruments MODIFY COLUMN {column} DECIMAL(30, 2) NULL"))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
