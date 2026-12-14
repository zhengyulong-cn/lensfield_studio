"""Persist monitoring settings and accept alerts evaluated in an open workspace."""

from datetime import datetime, timedelta
from typing import Annotated, Literal, Self

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import BEIJING
from app.infrastructure.position_repository import alerts, position_query, positions
from app.infrastructure.watchlist_repository import watchlists
from app.routers.trade_records import Price
from app.routers.watchlists import Symbol

router = APIRouter(prefix="/positions", tags=["positions"])
Session = Annotated[AsyncSession, Depends(get_mysql_session)]
Kind = Literal["stop", "candle", "structure"]


def now():
    return datetime.now(BEIJING).replace(tzinfo=None, microsecond=0)


class PositionInput(Symbol):
    model_config = ConfigDict(extra="forbid")
    direction: Literal["long", "short"]
    lots: int = Field(gt=0, le=2147483647, strict=True)
    open_time: datetime
    cost: Price
    stop_price: Price
    conditions: list[Kind] = Field(min_length=1, max_length=3)
    days: Literal[3, 7, 14]
    frequency: Literal["once", "repeat"]
    popup: bool
    sound: bool
    enabled: bool

    @field_validator("open_time")
    @classmethod
    def local_time(cls, value: datetime):
        if value.tzinfo:
            value = value.astimezone(BEIJING)
        if value.year < 1000:
            raise ValueError("开仓时间超出范围")
        return value.replace(tzinfo=None, microsecond=0)

    @model_validator(mode="after")
    def validate_settings(self) -> Self:
        if self.open_time > now():
            raise ValueError("开仓时间不能晚于现在")
        if not self.popup and not self.sound:
            raise ValueError("请至少选择一种通知方式")
        if len(set(self.conditions)) != len(self.conditions):
            raise ValueError("监控条件不能重复")
        return self


class Position(PositionInput):
    id: int
    revision: int
    expires_at: datetime
    closed_at: datetime | None
    price_tick: float | None
    tick_value: float | None


class Toggle(BaseModel):
    enabled: bool


class AlertDetails(BaseModel):
    kind: Kind
    bar_time: int = Field(gt=0, le=253402300799)
    price: Price
    reason: str = Field(min_length=1, max_length=255)


class Trigger(AlertDetails):
    revision: int = Field(gt=0)


class AlertRecord(AlertDetails, Symbol):
    id: int
    position_id: int
    direction: Literal["long", "short"]
    triggered_at: datetime


async def lock_open(session: AsyncSession, position_id: int):
    row = (await session.execute(
        select(positions).where(positions.c.id == position_id).with_for_update()
    )).mappings().one_or_none()
    if row is None:
        raise HTTPException(404, "持仓不存在")
    if row["closed_at"] is not None:
        raise HTTPException(409, "该持仓已平仓")
    return row


async def save_changes(session: AsyncSession, position_id: int, **changes):
    await session.execute(update(positions).where(positions.c.id == position_id).values(
        revision=positions.c.revision + 1, **changes,
    ))
    await session.commit()


@router.get("", response_model=list[Position])
async def list_positions(session: Session):
    query = position_query().order_by(positions.c.closed_at.is_not(None), positions.c.id.desc())
    return (await session.execute(query)).mappings().all()


@router.post("", status_code=201)
async def create_position(body: PositionInput, session: Session):
    lists = (await session.execute(select(watchlists.c.contracts))).scalars()
    symbol = {"exchange": body.exchange, "contract": body.contract}
    if not any(symbol in contracts for contracts in lists):
        raise HTTPException(422, "请从自选列表中选择合约")
    result = await session.execute(insert(positions).values(
        **body.model_dump(), expires_at=now() + timedelta(days=body.days),
    ))
    await session.commit()
    return {"id": result.inserted_primary_key[0]}


@router.put("/{position_id}", status_code=204)
async def edit_position(position_id: int, body: PositionInput, session: Session):
    row = await lock_open(session, position_id)
    if (row["exchange"], row["contract"]) != (body.exchange, body.contract):
        raise HTTPException(422, "已录入持仓的合约不能变更")
    await save_changes(session, position_id, **body.model_dump(), expires_at=now() + timedelta(days=body.days))


@router.post("/{position_id}/monitor", status_code=204)
async def toggle_monitor(position_id: int, body: Toggle, session: Session):
    row = await lock_open(session, position_id)
    expires_at = now() + timedelta(days=row["days"]) if body.enabled else row["expires_at"]
    await save_changes(session, position_id, enabled=body.enabled, expires_at=expires_at)


@router.post("/{position_id}/close", status_code=204)
async def close_position(position_id: int, session: Session):
    await lock_open(session, position_id)
    await save_changes(session, position_id, enabled=False, closed_at=now())


@router.get("/alerts", response_model=list[AlertRecord])
async def list_alerts(session: Session, before: int | None = None, limit: int = Query(50, ge=1, le=200)):
    query = select(alerts).order_by(alerts.c.id.desc()).limit(limit)
    if before is not None:
        query = query.where(alerts.c.id < before)
    return [dict(row) for row in (await session.execute(query)).mappings()]


@router.post("/{position_id}/alerts")
async def record_alert(position_id: int, body: Trigger, session: Session):
    # Serialize tabs and devices. Only the client that inserts the record should notify.
    row = await lock_open(session, position_id)
    current = now()
    if (row["revision"] != body.revision or not row["enabled"]
            or row["expires_at"] <= current or current < row["open_time"]
            or body.kind not in row["conditions"]):
        return {"accepted": False, "refresh": True}
    existing = await session.execute(select(alerts.c.id).where(
        alerts.c.position_id == position_id, alerts.c.kind == body.kind,
        alerts.c.bar_time == body.bar_time,
    ))
    if existing.scalar_one_or_none() is not None:
        return {"accepted": False, "refresh": False}
    await session.execute(insert(alerts).values(
        position_id=position_id, exchange=row["exchange"], contract=row["contract"],
        direction=row["direction"], triggered_at=current, **body.model_dump(exclude={"revision"}),
    ))
    once = row["frequency"] == "once"
    if once:
        await save_changes(session, position_id, enabled=False)
    else:
        await session.commit()
    return {"accepted": True, "refresh": once}
