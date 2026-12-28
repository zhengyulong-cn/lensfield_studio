import asyncio
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, ConfigDict, Field, StrictBool, ValidationError, field_serializer, model_validator
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure import alert_repository as repo
from app.infrastructure.dependencies import get_mysql_session
from app.routers.watchlists import Symbol
from app.services.alert_signals import PRICE_KINDS

router = APIRouter(prefix="/alerts", tags=["alerts"])
Session = Annotated[AsyncSession, Depends(get_mysql_session)]
Amount = Annotated[Decimal, Field(gt=0, decimal_places=2, max_digits=20)]


class ConfigBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_serializer("*", when_used="json", check_fields=False)
    def serialize_amounts(self, value):
        return format(value, ".2f") if isinstance(value, Decimal) else value


class PriceConfig(ConfigBase):
    price: Amount


class PriceUpdate(ConfigBase):
    price: Amount


class ChannelConfig(ConfigBase):
    lower_price: Amount
    upper_price: Amount

    @model_validator(mode="after")
    def check_bounds(self):
        if self.lower_price >= self.upper_price:
            raise ValueError("通道下轨必须小于上轨")
        return self


class PeriodConfig(ConfigBase):
    period: Literal[300, 900, 1800, 3600, 10800]


class PositionConfig(ConfigBase):
    direction: Literal["long", "short"]
    cost: Amount
    stop_price: Amount


class Rule(Symbol):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["price_up", "price_down", "price_cross", "channel_enter", "channel_exit", "bullish", "bearish",
                  "ema_up", "ema_down", "macd_up", "macd_down", "position"]
    config: dict
    frequency: Literal["once", "bar", "daily"] = "once"
    days: Literal[1, 3, 7] = 3

    @model_validator(mode="after")
    def check_settings(self):
        config_type = (PositionConfig if self.kind == "position" else
                       ChannelConfig if self.kind in ("channel_enter", "channel_exit") else
                       PriceConfig if self.kind in PRICE_KINDS else PeriodConfig)
        try:
            self.config = config_type.model_validate(self.config).model_dump(mode="json")
        except ValidationError as exc:
            raise ValueError("监控参数不正确：" + "; ".join(
                item["msg"].removeprefix("Value error, ") for item in exc.errors()
            )) from exc
        if self.kind == "position":
            self.frequency = "bar"
        return self


class RuleSwitch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: StrictBool


@router.get("")
async def list_rules(request: Request, session: Session):
    rows = (await session.execute(select(repo.rules).order_by(repo.rules.c.id.desc()))).mappings()
    return [dict(row, realtime=f"{row['exchange']}.{row['contract']}" in request.app.state.realtime.symbols)
            for row in rows]


def rule_values(body: Rule, request: Request):
    symbol = f"{body.exchange}.{body.contract}"
    if symbol not in request.app.state.realtime.symbols:
        raise HTTPException(422, "请先在数据管理中同步该合约的 K 线并开启实时采集")
    start = repo.now()
    return dict(**body.model_dump(), reset_at=start, expires_at=start + timedelta(days=body.days), triggered=False)


@router.post("", status_code=201)
async def create_rule(body: Rule, request: Request, session: Session):
    values = rule_values(body, request)
    result = await session.execute(insert(repo.rules).values(**values, created_at=values["reset_at"]))
    await session.commit()
    await request.app.state.alerts.refresh()
    return {"id": result.inserted_primary_key[0]}


@router.put("/{rule_id}")
async def edit_rule(rule_id: int, body: Rule, request: Request, session: Session):
    rules = repo.rules
    kind = await session.scalar(select(rules.c.kind).where(rules.c.id == rule_id).with_for_update())
    if kind is None:
        raise HTTPException(404, "监控已删除，请刷新列表")
    if (kind == "position") != (body.kind == "position"):
        raise HTTPException(422, "基础监控和持仓监控不能互相转换")
    await session.execute(update(rules).where(rules.c.id == rule_id).values(
        **rule_values(body, request), revision=rules.c.revision + 1,
    ))
    await session.commit()
    await request.app.state.alerts.refresh()
    return {"id": rule_id}


@router.patch("/{rule_id}/price")
async def move_price_rule(rule_id: int, body: PriceUpdate, request: Request, session: Session):
    rules = repo.rules
    rule = (await session.execute(
        select(rules).where(rules.c.id == rule_id).with_for_update()
    )).mappings().one_or_none()
    if rule is None:
        raise HTTPException(404, "监控已删除，请刷新列表")
    if rule["kind"] not in {"price_up", "price_down", "price_cross"}:
        raise HTTPException(422, "只有价格预警支持拖动修改")
    config = dict(rule["config"] or {})
    config["price"] = format(body.price, ".2f")
    now = repo.now()
    await session.execute(
        update(rules).where(rules.c.id == rule_id).values(
            config=config,
            reset_at=now,
            expires_at=now + timedelta(days=rule["days"]),
            triggered=False,
            revision=rules.c.revision + 1,
        )
    )
    await session.commit()
    await request.app.state.alerts.refresh()
    return {"id": rule_id, "price": config["price"]}


@router.patch("/{rule_id}/enabled", status_code=204)
async def switch_rule(rule_id: int, body: RuleSwitch, request: Request, session: Session):
    rules = repo.rules
    rule = (await session.execute(
        select(rules).where(rules.c.id == rule_id).with_for_update()
    )).mappings().one_or_none()
    if rule is None:
        raise HTTPException(404, "监控已删除，请刷新列表")
    if body.enabled and (rule["triggered"] or rule["expires_at"] <= repo.now()):
        raise HTTPException(409, "监控已结束，请编辑并重置后再开启")
    await session.execute(update(rules).where(rules.c.id == rule_id).values(enabled=body.enabled))
    await session.commit()
    await request.app.state.alerts.refresh()


@router.delete("/{rule_id}", status_code=204)
async def remove_rule(rule_id: int, request: Request, session: Session):
    await session.execute(delete(repo.rules).where(repo.rules.c.id == rule_id))
    await session.commit()
    await request.app.state.alerts.refresh()


@router.get("/logs")
async def history(
    session: Session,
    before: int | None = Query(None, gt=0),
    trade_day: date | None = None,
):
    query = select(repo.logs).order_by(repo.logs.c.id.desc()).limit(50)
    if before:
        query = query.where(repo.logs.c.id < before)
    if trade_day is not None:
        if trade_day.weekday() >= 5:
            raise HTTPException(422, "交易日须为周一至周五")
        previous = trade_day - timedelta(days=3 if trade_day.weekday() == 0 else 1)
        start = datetime.combine(previous, time(21))
        end = datetime.combine(trade_day, time(21))
        query = query.where(repo.logs.c.time >= start, repo.logs.c.time < end)
    return (await session.execute(query)).mappings().all()


@router.websocket("/stream")
async def stream(socket: WebSocket, after: int | None = Query(None, ge=0)):
    service = socket.app.state.alerts
    ready = asyncio.Event()
    service.clients.add(ready)
    receiver = None
    waiter = None
    try:
        if after is None:
            async with service.sessions() as session:
                after = await session.scalar(select(func.max(repo.logs.c.id))) or 0
        await socket.accept()
        await socket.send_json({"cursor": after})
        receiver = asyncio.create_task(socket.receive())
        while True:
            ready.clear()
            async with service.sessions() as session:
                query = select(repo.logs).where(repo.logs.c.id > after).order_by(repo.logs.c.id).limit(100)
                rows = (await session.execute(query)).mappings().all()
            for row in rows:
                await socket.send_json(jsonable_encoder(dict(row)))
                after = row["id"]
            if len(rows) == 100:
                continue
            waiter = asyncio.create_task(ready.wait())
            done, _ = await asyncio.wait({receiver, waiter}, return_when=asyncio.FIRST_COMPLETED)
            if receiver in done:
                waiter.cancel()
                if receiver.result()["type"] == "websocket.disconnect":
                    break
                receiver = asyncio.create_task(socket.receive())
    except WebSocketDisconnect:
        pass
    finally:
        service.clients.discard(ready)
        for task in (waiter, receiver):
            if task:
                task.cancel()
