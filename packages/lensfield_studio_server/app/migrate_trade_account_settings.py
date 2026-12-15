"""Add optional capital and volatility settings to existing trading accounts."""

import asyncio

from sqlalchemy import text

from app.config import get_settings
from app.infrastructure.mysql import create_mysql_engine


async def main():
    engine = create_mysql_engine(get_settings())
    try:
        async with engine.begin() as connection:
            for column, definition in (
                ("capital", "DECIMAL(20, 2) NULL"),
                ("volatility_ratio", "DECIMAL(10, 2) NULL"),
            ):
                result = await connection.execute(
                    text(
                        "SELECT 1 FROM information_schema.columns "
                        "WHERE table_schema = DATABASE() AND table_name = 'trade_accounts' "
                        "AND column_name = :column"
                    ),
                    {"column": column},
                )
                if result.scalar_one_or_none() is None:
                    await connection.execute(
                        text(f"ALTER TABLE trade_accounts ADD COLUMN {column} {definition}")
                    )
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
