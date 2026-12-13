"""Migrate trade prices and amounts without silently rounding historical records."""

import asyncio

from sqlalchemy import text

from app.config import get_settings
from app.infrastructure.mysql import create_mysql_engine


async def main():
    engine = create_mysql_engine(get_settings())
    try:
        async with engine.begin() as connection:
            pending = await connection.scalar(text("""
                SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'trade_records'
                  AND column_name IN ('open_price', 'close_price', 'fee', 'profit')
                  AND numeric_scale <> 2
            """))
            if not pending:
                return
            if await connection.scalar(text("""
                SELECT 1 FROM trade_records
                WHERE open_price <> ROUND(open_price, 2) OR close_price <> ROUND(close_price, 2)
                   OR fee <> ROUND(fee, 2) OR profit <> ROUND(profit, 2)
                LIMIT 1
            """)):
                raise ValueError("已有交易记录超过两位小数，请先核对金额再迁移")
            await connection.execute(text("""
                ALTER TABLE trade_records
                    MODIFY open_price DECIMAL(20, 2) NOT NULL,
                    MODIFY close_price DECIMAL(20, 2) NULL,
                    MODIFY fee DECIMAL(20, 2) NOT NULL,
                    MODIFY profit DECIMAL(20, 2) NULL
            """))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
