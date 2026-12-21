"""Add and initialize the default trading account for existing installations."""

import asyncio

from sqlalchemy import text

from app.config import get_settings
from app.infrastructure.mysql import create_mysql_engine


async def main():
    engine = create_mysql_engine(get_settings())
    try:
        async with engine.connect() as connection:
            exists = await connection.scalar(text(
                "SELECT 1 FROM information_schema.tables "
                "WHERE table_schema = DATABASE() AND table_name = 'trade_accounts'"
            ))
            if not exists:
                print("交易账户表尚未创建，启动服务时将自动创建。")
                return
            lock_name = await connection.scalar(text(
                "SELECT CONCAT('lensfield:trade_accounts:', LEFT(SHA2(DATABASE(), 256), 32))"
            ))
            acquired = await connection.scalar(text("SELECT GET_LOCK(:name, 10)"), {"name": lock_name})
            if acquired != 1:
                raise RuntimeError("交易账户正在更新，请稍后重试")
            try:
                column = await connection.scalar(text(
                    "SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() "
                    "AND table_name = 'trade_accounts' AND column_name = 'is_default'"
                ))
                if not column:
                    await connection.execute(text(
                        "ALTER TABLE trade_accounts ADD COLUMN is_default BOOLEAN NOT NULL DEFAULT 0"
                    ))
                default_id = await connection.scalar(text(
                    "SELECT id FROM trade_accounts ORDER BY is_default DESC, id ASC LIMIT 1"
                ))
                if default_id is not None:
                    await connection.execute(text(
                        "UPDATE trade_accounts SET is_default = (id = :id)"
                    ), {"id": default_id})
                await connection.commit()
                print("默认交易账户配置已完成。")
            except BaseException:
                await connection.rollback()
                raise
            finally:
                await connection.execute(text("SELECT RELEASE_LOCK(:name)"), {"name": lock_name})
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
