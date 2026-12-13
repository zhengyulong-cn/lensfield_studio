"""Files are staged until a consumer claims them in the same transaction as its data."""

from sqlalchemy import Column, DateTime, LargeBinary, String, Table, delete, update
from sqlalchemy.dialects.mysql import MEDIUMBLOB
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.kline_repository import metadata

uploads = Table(
    "uploads", metadata,
    Column("id", String(32), primary_key=True),
    Column("name", String(255), nullable=False),
    Column("media_type", String(32), nullable=False),
    Column("content", LargeBinary().with_variant(MEDIUMBLOB(), "mysql"), nullable=False),
    Column("expires_at", DateTime, index=True),
)


async def replace_uploads(session: AsyncSession, previous: list[str], current: list[str]) -> None:
    added = set(current) - set(previous)
    removed = set(previous) - set(current)
    if added:
        result = await session.execute(
            update(uploads)
            .where(uploads.c.id.in_(added), uploads.c.expires_at.is_not(None))
            .values(expires_at=None)
        )
        if result.rowcount != len(added):
            raise ValueError("上传文件不存在或已被使用，请重新上传")
    if removed:
        await session.execute(delete(uploads).where(uploads.c.id.in_(removed)))
