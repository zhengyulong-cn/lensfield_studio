"""Watchlist CRUD and atomic contract moves."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import split_symbol
from app.infrastructure.watchlist_repository import exists, get_lists, watchlists

router = APIRouter(prefix="/watchlists", tags=["watchlists"])
Session = Annotated[AsyncSession, Depends(get_mysql_session)]


class ListName(BaseModel):
    name: str = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("列表名称不能为空")
        return value


class Symbol(BaseModel):
    symbol: str = Field(min_length=1, max_length=128, pattern=r"^\S+$")

    @field_validator("symbol")
    @classmethod
    def validate_symbol(cls, value: str) -> str:
        split_symbol(value)
        return value


class MoveSymbol(Symbol):
    target_list_id: int | None = Field(default=None, gt=0)
    target_index: int | None = Field(default=None, ge=0)


async def lock_list(session: AsyncSession, list_id: int):
    row = (await session.execute(select(watchlists).where(watchlists.c.id == list_id).with_for_update())).mappings().one_or_none()
    if row is None:
        raise HTTPException(404, "自选列表不存在")
    return row


async def require_list(session: AsyncSession, list_id: int) -> None:
    if not await exists(session, list_id):
        raise HTTPException(404, "自选列表不存在")


@router.get("")
async def list_watchlists(session: Session):
    return await get_lists(session)


@router.post("", status_code=201)
async def create_watchlist(body: ListName, session: Session):
    try:
        result = await session.execute(insert(watchlists).values(name=body.name, symbols=[]))
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(409, "列表名称已存在") from exc
    return {"id": result.inserted_primary_key[0], "name": body.name, "symbols": []}


@router.patch("/{list_id}")
async def rename_watchlist(list_id: int, body: ListName, session: Session):
    await require_list(session, list_id)
    try:
        await session.execute(update(watchlists).where(watchlists.c.id == list_id).values(name=body.name))
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(409, "列表名称已存在") from exc
    return {"id": list_id, "name": body.name}


@router.delete("/{list_id}", status_code=204)
async def delete_watchlist(list_id: int, session: Session):
    result = await session.execute(delete(watchlists).where(watchlists.c.id == list_id))
    if not result.rowcount:
        raise HTTPException(404, "自选列表不存在")
    await session.commit()
    return Response(status_code=204)


@router.post("/{list_id}/items", status_code=201)
async def add_item(list_id: int, body: Symbol, session: Session):
    row = await lock_list(session, list_id)
    if body.symbol in row["symbols"]:
        raise HTTPException(409, "该合约已在列表中")
    await session.execute(update(watchlists).where(watchlists.c.id == list_id).values(symbols=[*row["symbols"], body.symbol]))
    await session.commit()
    return {"symbol": body.symbol}


@router.delete("/{list_id}/items/{symbol}", status_code=204)
async def delete_item(list_id: int, symbol: str, session: Session):
    row = await lock_list(session, list_id)
    if symbol not in row["symbols"]:
        raise HTTPException(404, "合约不在该列表中")
    await session.execute(update(watchlists).where(watchlists.c.id == list_id).values(symbols=[item for item in row["symbols"] if item != symbol]))
    await session.commit()
    return Response(status_code=204)


@router.post("/{list_id}/move")
async def move_item(list_id: int, body: MoveSymbol, session: Session):
    if body.target_list_id is None and body.target_index is None:
        raise HTTPException(422, "需要提供目标列表或目标位置")
    if body.target_list_id is None or body.target_list_id == list_id:
        row = await lock_list(session, list_id)
        symbols = list(row["symbols"])
        if body.symbol not in symbols:
            raise HTTPException(404, "合约不在列表中")
        target_index = min(body.target_index if body.target_index is not None else len(symbols) - 1, len(symbols) - 1)
        current_index = symbols.index(body.symbol)
        symbols.pop(current_index)
        symbols.insert(target_index, body.symbol)
        await session.execute(update(watchlists).where(watchlists.c.id == list_id).values(symbols=symbols))
        await session.commit()
        return {"symbol": body.symbol, "list_id": list_id, "target_index": target_index, "symbols": symbols}
    target_list_id = body.target_list_id
    if target_list_id is None:
        raise HTTPException(400, "目标列表不能与原列表相同")
    ids = sorted((list_id, body.target_list_id))
    locked = (await session.execute(select(watchlists).where(watchlists.c.id.in_(ids)).order_by(watchlists.c.id).with_for_update())).mappings().all()
    if len(locked) != 2:
        raise HTTPException(404, "原列表或目标列表不存在")
    by_id = {row["id"]: row for row in locked}
    source = by_id[list_id]["symbols"]
    target = by_id[body.target_list_id]["symbols"]
    if body.symbol not in source:
        raise HTTPException(404, "合约不在原列表中")
    if body.symbol in target:
        raise HTTPException(409, "目标列表中已有该合约")
    await session.execute(update(watchlists).where(watchlists.c.id == list_id).values(symbols=[item for item in source if item != body.symbol]))
    target_index = min(body.target_index if body.target_index is not None else len(target), len(target))
    next_target = list(target)
    next_target.insert(target_index, body.symbol)
    await session.execute(update(watchlists).where(watchlists.c.id == target_list_id).values(symbols=next_target))
    await session.commit()
    return {"symbol": body.symbol, "target_list_id": target_list_id, "target_index": target_index, "symbols": next_target}
