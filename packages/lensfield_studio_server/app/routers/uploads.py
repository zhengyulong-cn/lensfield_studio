"""Reusable filesystem-backed file uploads and authenticated downloads."""

import mimetypes
import re
from io import BytesIO
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

from app.config import PROJECT_DIR

router = APIRouter(prefix="/uploads", tags=["uploads"])
STORAGE_ROOT = PROJECT_DIR / "storage"
MAX_FILES = 12
MAX_BYTES = 8 * 1024 * 1024
MAX_BATCH_BYTES = 32 * 1024 * 1024
PREFIX_PATTERN = r"^[a-z0-9]+(?:[-_][a-z0-9]+)*$"
FILE_PATTERN = r"^[a-f0-9]{32}(?:\.[a-z0-9]{1,10})?$"


class FileInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")
    prefix: str = Field(pattern=PREFIX_PATTERN, max_length=64)
    id: str = Field(pattern=FILE_PATTERN, max_length=43)
    name: str = Field(min_length=1, max_length=255)
    size: int = Field(ge=0, le=MAX_BYTES, strict=True)


def path_for(prefix: str, file_id: str) -> Path:
    if not re.fullmatch(PREFIX_PATTERN, prefix) or len(prefix) > 64 or not re.fullmatch(FILE_PATTERN, file_id):
        raise HTTPException(404, "文件不存在")
    root = STORAGE_ROOT.resolve()
    path = (root / prefix / file_id).resolve()
    if path.parent != root / prefix:
        raise HTTPException(404, "文件不存在")
    return path


async def file_exists(file: FileInfo) -> bool:
    path = path_for(file.prefix, file.id)
    return await run_in_threadpool(path.is_file) and (await run_in_threadpool(path.stat)).st_size == file.size


def write_batch(items: list[tuple[Path, bytes]]) -> None:
    written = []
    try:
        for path, content in items:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as target:
                written.append(path)
                target.write(content)
    except Exception:
        for path in written:
            path.unlink(missing_ok=True)
        raise


def valid_image(path: Path) -> bool:
    try:
        content = path.read_bytes()
        with Image.open(BytesIO(content), formats=["PNG", "JPEG", "WEBP"]) as image:
            if image.width * image.height > 32_000_000:
                return False
            actual_format = image.format
            image.verify()
        with Image.open(BytesIO(content), formats=["PNG", "JPEG", "WEBP"]) as image:
            image.load()
        return path.suffix in {"PNG": {".png"}, "JPEG": {".jpg", ".jpeg"}, "WEBP": {".webp"}}[actual_format]
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        return False


async def validate_images(files: list[FileInfo], prefix: str):
    for file in files:
        if (file.prefix != prefix or not await file_exists(file)
                or not await run_in_threadpool(valid_image, path_for(file.prefix, file.id))):
            raise HTTPException(422, "截图不存在或不属于当前功能，请重新上传")


@router.post("", status_code=201, response_model=list[FileInfo])
async def upload_files(prefix: Annotated[str, Form(pattern=PREFIX_PATTERN, max_length=64)], files: Annotated[list[UploadFile], File()]):
    if not 1 <= len(files) <= MAX_FILES:
        raise HTTPException(422, f"每次上传 1 至 {MAX_FILES} 个文件")
    if sum(file.size or 0 for file in files) > MAX_BATCH_BYTES:
        raise HTTPException(413, "一次上传的文件总大小不能超过 32 MB")
    items = []
    records = []
    total = 0
    for file in files:
        content = await file.read(MAX_BYTES + 1)
        total += len(content)
        if len(content) > MAX_BYTES:
            raise HTTPException(413, "单个文件不能超过 8 MB")
        if total > MAX_BATCH_BYTES:
            raise HTTPException(413, "一次上传的文件总大小不能超过 32 MB")
        name = (file.filename or "file").replace("\\", "/").rsplit("/", 1)[-1][:255] or "file"
        suffix = Path(name).suffix.lower()
        if not re.fullmatch(r"\.[a-z0-9]{1,10}", suffix):
            suffix = ""
        info = FileInfo(prefix=prefix, id=uuid4().hex + suffix, name=name, size=len(content))
        records.append(info)
        items.append((path_for(prefix, info.id), content))
    await run_in_threadpool(write_batch, items)
    return records


@router.get("/{prefix}/{file_id}")
async def read_file(prefix: str, file_id: str):
    path = path_for(prefix, file_id)
    if not await run_in_threadpool(path.is_file):
        raise HTTPException(404, "文件不存在")
    media_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    inline = media_type in {"image/png", "image/jpeg", "image/webp", "image/gif"}
    return FileResponse(path, media_type=media_type if inline else "application/octet-stream", filename=path.name,
                        content_disposition_type="inline" if inline else "attachment",
                        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"})
