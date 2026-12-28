"""Watchlist CRUD and atomic contract moves."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import delete, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.dependencies import get_mysql_session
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
    exchange: str = Field(min_length=1, max_length=32, pattern=r"^[^.\s]+$")
    contract: str = Field(min_length=1, max_length=95, pattern=r"^[^.\s]+$")

class MoveSymbol(Symbol):
    target_list_id: int | None = Field(default=None, gt=0)
    target_index: int | None = Field(default=None, ge=0)

class ListUpdate(BaseModel):
    id: int = Field(gt=0)
    original: list[Symbol]
    contracts: list[Symbol]

    @model_validator(mode="after")
    def unique_contracts(self):
        for items in (self.original, self.contracts):
            if len({(item.exchange, item.contract) for item in items}) != len(items):
                raise ValueError("自选列表中不能包含重复合约")
        return self

class BatchUpdate(BaseModel):
    lists: list[ListUpdate] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_lists(self):
        if len({item.id for item in self.lists}) != len(self.lists):
            raise ValueError("不能重复提交自选列表")
        return self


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
        result = await session.execute(insert(watchlists).values(name=body.name, contracts=[]))
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(409, "列表名称已存在") from exc
    return {"id": result.inserted_primary_key[0], "name": body.name, "contracts": []}

@router.put("/contracts")
async def update_contracts(body: BatchUpdate, session: Session):
    ids = sorted(item.id for item in body.lists)
    rows = (await session.execute(
        select(watchlists).where(watchlists.c.id.in_(ids)).order_by(watchlists.c.id).with_for_update()
    )).mappings().all()
    by_id = {row["id"]: row for row in rows}
    if len(by_id) != len(ids):
        raise HTTPException(409, "自选列表已发生变化，请重新打开管理窗口")
    for item in body.lists:
        if by_id[item.id]["contracts"] != [symbol.model_dump() for symbol in item.original]:
            raise HTTPException(409, "自选列表已发生变化，请重新打开管理窗口")
    for item in body.lists:
        await session.execute(
            update(watchlists).where(watchlists.c.id == item.id)
            .values(contracts=[symbol.model_dump() for symbol in item.contracts])
        )
    await session.commit()
    return {"updated": len(ids)}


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
    item = body.model_dump()
    if item in row["contracts"]:
        raise HTTPException(409, "该合约已在列表中")
    await session.execute(update(watchlists).where(watchlists.c.id == list_id).values(contracts=[*row["contracts"], item]))
    await session.commit()
    return item


@router.delete("/{list_id}/items/{exchange}/{contract}", status_code=204)
async def delete_item(list_id: int, exchange: str, contract: str, session: Session):
    symbol = {"exchange": exchange, "contract": contract}
    row = await lock_list(session, list_id)
    if symbol not in row["contracts"]:
        raise HTTPException(404, "合约不在该列表中")
    await session.execute(update(watchlists).where(watchlists.c.id == list_id).values(contracts=[item for item in row["contracts"] if item != symbol]))
    await session.commit()
    return Response(status_code=204)


@router.post("/{list_id}/move")
async def move_item(list_id: int, body: MoveSymbol, session: Session):
    if body.target_list_id is None and body.target_index is None:
        raise HTTPException(422, "需要提供目标列表或目标位置")
    if body.target_list_id is None or body.target_list_id == list_id:
        row = await lock_list(session, list_id)
        symbols = list(row["contracts"])
        item = body.model_dump(exclude_none=True); item.pop("target_list_id", None); item.pop("target_index", None)
        if item not in symbols:
            raise HTTPException(404, "合约不在列表中")
        target_index = min(body.target_index if body.target_index is not None else len(symbols) - 1, len(symbols) - 1)
        current_index = symbols.index(item)
        symbols.pop(current_index)
        symbols.insert(target_index, item)
        await session.execute(update(watchlists).where(watchlists.c.id == list_id).values(contracts=symbols))
        await session.commit()
        return {**item, "list_id": list_id, "target_index": target_index, "contracts": symbols}
    target_list_id = body.target_list_id
    if target_list_id is None:
        raise HTTPException(400, "目标列表不能与原列表相同")
    ids = sorted((list_id, body.target_list_id))
    locked = (await session.execute(select(watchlists).where(watchlists.c.id.in_(ids)).order_by(watchlists.c.id).with_for_update())).mappings().all()
    if len(locked) != 2:
        raise HTTPException(404, "原列表或目标列表不存在")
    by_id = {row["id"]: row for row in locked}
    source = by_id[list_id]["contracts"]
    target = by_id[body.target_list_id]["contracts"]
    item = body.model_dump(exclude_none=True); item.pop("target_list_id", None); item.pop("target_index", None)
    if item not in source:
        raise HTTPException(404, "合约不在原列表中")
    if item in target:
        raise HTTPException(409, "目标列表中已有该合约")
    await session.execute(update(watchlists).where(watchlists.c.id == list_id).values(contracts=[x for x in source if x != item]))
    target_index = min(body.target_index if body.target_index is not None else len(target), len(target))
    next_target = list(target)
    next_target.insert(target_index, item)
    await session.execute(update(watchlists).where(watchlists.c.id == target_list_id).values(contracts=next_target))
    await session.commit()
    return {**item, "target_list_id": target_list_id, "target_index": target_index, "contracts": next_target}
