"""Daily review documents reference existing trades across accounts."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.trade_repository import review_journals as journals, trade_accounts, trade_records
from app.routers.trade_records import Note, Trade
from app.routers.uploads import FileInfo, MAX_FILES, validate_images

router = APIRouter(prefix="/review-journals", tags=["review-journals"])
Session = Annotated[AsyncSession, Depends(get_mysql_session)]


class Observation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    images: list[FileInfo] = Field(default_factory=list, max_length=MAX_FILES)
    description: Note = ""


class Content(BaseModel):
    model_config = ConfigDict(extra="forbid")
    missed: list[Observation] = Field(default_factory=list)
    restrained: list[Observation] = Field(default_factory=list)
    discipline: Note = ""
    conclusion: Note = ""


class JournalInput(Content):
    trade_ids: list[Annotated[int, Field(gt=0, strict=True)]]

    @field_validator("trade_ids")
    @classmethod
    def unique_trades(cls, ids):
        if len(ids) != len(set(ids)):
            raise ValueError("不能重复关联同一笔交易")
        return ids


class LinkedTrade(Trade):
    account_name: str
    account: str


class Journal(Content):
    day: date
    trades: list[LinkedTrade] = Field(default_factory=list)


@router.get("")
async def journal_dates(session: Session) -> list[date]:
    return (await session.execute(select(journals.c.day).order_by(journals.c.day.desc()))).scalars().all()


@router.get("/{day}")
async def get_journal(day: date, session: Session) -> Journal:
    row = (await session.execute(select(journals).where(journals.c.day == day))).mappings().one_or_none()
    if row is None:
        return Journal(day=day)
    content = dict(row)
    trade_ids = content.pop("trade_ids")
    if not trade_ids:
        return Journal(**content)
    query = (
        select(trade_records, trade_accounts.c.name.label("account_name"), trade_accounts.c.account)
        .select_from(trade_records.join(trade_accounts))
        .where(trade_records.c.id.in_(trade_ids))
    )
    by_id = {trade["id"]: trade for trade in (await session.execute(query)).mappings()}
    # Preserve the journal's order and skip trades deleted since the last save.
    return Journal(**content, trades=[by_id[key] for key in trade_ids if key in by_id])


@router.put("/{day}")
async def save_journal(day: date, body: JournalInput, session: Session) -> Journal:
    for item in body.missed + body.restrained:
        if not item.images and not item.description.strip():
            raise HTTPException(422, "请添加截图或文字说明，或删除空白条目")
        await validate_images(item.images, "review-journals")
    if body.trade_ids:
        query = select(trade_records.c.id).where(trade_records.c.id.in_(body.trade_ids)).with_for_update(read=True)
        existing = set((await session.execute(query)).scalars())
        if existing != set(body.trade_ids):
            raise HTTPException(422, "关联的交易记录已不存在，请移除失效的关联")
    values = body.model_dump()
    exists = await session.scalar(select(journals.c.day).where(journals.c.day == day).with_for_update())
    if exists:
        await session.execute(update(journals).where(journals.c.day == day).values(**values))
    else:
        await session.execute(insert(journals).values(day=day, **values))
    result = await get_journal(day, session)
    await session.commit()
    return result
