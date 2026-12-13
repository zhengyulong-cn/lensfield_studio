"""Create missing application tables: python -m app.init_db."""
import asyncio
from app.config import get_settings
from app.infrastructure.mysql import create_mysql_engine, create_tables


async def main():
    engine = create_mysql_engine(get_settings())
    try:
        async with engine.begin() as connection:
            await connection.run_sync(create_tables)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
