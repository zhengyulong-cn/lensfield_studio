"""Create the initial market-data schema: python -m app.init_db."""
import asyncio
from app.config import get_settings
from app.infrastructure.kline_repository import metadata
from app.infrastructure import watchlist_repository
from app.infrastructure import future_instrument_repository
from app.infrastructure import trade_repository, uploads
from app.infrastructure.mysql import create_mysql_engine


async def main():
    engine = create_mysql_engine(get_settings())
    try:
        async with engine.begin() as connection:
            await connection.run_sync(metadata.create_all)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
