"""Reusable multipart image upload and preview endpoints."""

from datetime import datetime, timedelta, timezone
from io import BytesIO
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile
from PIL import Image, UnidentifiedImageError
from sqlalchemy import delete, insert, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.uploads import uploads

router = APIRouter(prefix="/uploads", tags=["uploads"])
Session = Annotated[AsyncSession, Depends(get_mysql_session)]
MAX_FILES = 12
MAX_BYTES = 8 * 1024 * 1024
MAX_BATCH_BYTES = 32 * 1024 * 1024
FORMATS = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}


def image_type(content: bytes) -> str:
    try:
        with Image.open(BytesIO(content), formats=list(FORMATS)) as image:
            if image.width * image.height > 32_000_000:
                raise HTTPException(413, "图片像素过大")
            media_type = FORMATS[image.format]
            image.verify()
        with Image.open(BytesIO(content), formats=list(FORMATS)) as image:
            image.load()
        return media_type
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "请上传有效的 PNG、JPEG 或 WebP 图片") from exc


@router.post("", status_code=201)
async def upload_files(files: list[UploadFile], session: Session):
    if not 1 <= len(files) <= MAX_FILES:
        raise HTTPException(422, f"每次上传 1 至 {MAX_FILES} 张图片")
    if sum(file.size or 0 for file in files) > MAX_BATCH_BYTES:
        raise HTTPException(413, "一次上传的图片总大小不能超过 32 MB")
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    staged = []
    for file in files:
        content = await file.read(MAX_BYTES + 1)
        if len(content) > MAX_BYTES:
            raise HTTPException(413, "单张图片不能超过 8 MB")
        media_type = await run_in_threadpool(image_type, content)
        staged.append({
            "id": uuid4().hex, "name": (file.filename or "image")[:255],
            "media_type": media_type, "content": content,
        })

    await session.execute(delete(uploads).where(uploads.c.expires_at <= now))
    for item in staged:
        await session.execute(insert(uploads).values(**item, expires_at=now + timedelta(days=1)))
    await session.commit()
    return [{"id": item["id"], "name": item["name"]} for item in staged]


@router.get("/{file_id}")
async def read_file(file_id: str, session: Session):
    row = (await session.execute(
        select(uploads.c.media_type, uploads.c.content).where(uploads.c.id == file_id)
    )).one_or_none()
    if row is None:
        raise HTTPException(404, "文件不存在")
    return Response(content=row.content, media_type=row.media_type, headers={
        "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    })
