"""期货行情接口。"""

from fastapi import APIRouter, Query, Request, Depends, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.encoders import jsonable_encoder
import asyncio
import json
import logging
from typing import Any
from datetime import datetime
from decimal import Decimal
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.services.data_provider.data_provider import DataProvider
from app.services.data_provider.data_models import KlineData
from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import BEIJING, get_aggregation_klines, get_klines as get_stored_klines, make_symbol, split_symbol
from app.services.kline_aggregation import _trading_day, aggregate_by_count
from app.infrastructure.kline_repository import get_review_klines
from app.services.trade_review import ReviewWindow, review_window
from app.infrastructure.future_instrument_repository import list_instruments, replace_active_instruments

router = APIRouter(prefix="/futures", tags=["futures"])
logger = logging.getLogger(__name__)


def _is_current_realtime_bar(bar: dict, now: datetime | None = None) -> bool:
    start = bar.get("start")
    if not isinstance(start, datetime):
        return False
    now = now or datetime.now(start.tzinfo or BEIJING)
    current_start = now.replace(minute=now.minute // 5 * 5, second=0, microsecond=0)
    return start == current_start


async def _live_period_data(websocket: WebSocket, symbol: str, interval_seconds: int, payload: dict) -> dict | None:
    bars_per_candle = {900: 3, 1800: 6, 3600: 12, 10800: 36}.get(interval_seconds)
    if bars_per_candle is None:
        return payload
    try:
        current = KlineData(
            date_time=datetime.fromisoformat(payload["date_time"]),
            open=Decimal(str(payload["open"])), high=Decimal(str(payload["high"])),
            low=Decimal(str(payload["low"])), close=Decimal(str(payload["close"])),
            volume=Decimal(str(payload["volume"])), hold=Decimal(str(payload["hold"])),
        )
        async with websocket.app.state.mysql_session_factory() as session:
            rows = await get_aggregation_klines(session, *split_symbol(symbol), bars_per_candle * 6 + 100)
        by_time = {row.date_time: row for row in rows}
        by_time[current.date_time] = current
        ordered = sorted(by_time.values(), key=lambda row: row.date_time)
        aggregated = aggregate_by_count(ordered, bars_per_candle, 1)
        if not aggregated:
            return None
        row = aggregated[-1]
        day_rows = [item for item in ordered if _trading_day(item.date_time) == _trading_day(row.date_time)]
        bucket_start = day_rows[((len(day_rows) - 1) // bars_per_candle) * bars_per_candle].date_time
        return {"date_time": row.date_time.isoformat(), "bucket_start": bucket_start.isoformat(), "open": row.open, "high": row.high, "low": row.low, "close": row.close, "volume": row.volume, "hold": row.hold}
    except Exception:
        logger = __import__("logging").getLogger(__name__)
        logger.exception("Failed to aggregate live %s K line for %s", interval_seconds, symbol)
        return None


@router.websocket("/stream")
async def stream_futures(websocket: WebSocket, exchange: str, contract: str, interval_seconds: int = 300):
    try:
        symbol = make_symbol(exchange, contract)
    except ValueError:
        await websocket.close(code=1008)
        return
    if interval_seconds not in (300, 900, 1800, 3600, 10800):
        await websocket.close(code=1008)
        return
    await websocket.accept()
    service = websocket.app.state.realtime
    queue = asyncio.Queue(maxsize=256)
    service.listeners.setdefault(symbol, set()).add(queue)
    receiver = asyncio.create_task(websocket.receive())
    pending_event = None
    try:
        latest = await service.redis.get(f"market:tqsdk:quote:last:{symbol}")
        if not latest:
            latest = await service.redis.get(f"market:tqsdk:tick:last:{symbol}")
        if latest:
            cached = json.loads(latest)
            cached.pop("symbol", None)
            await websocket.send_json({**cached, "exchange": exchange, "contract": contract})
        state = "sync_required" if symbol not in service.symbols else "waiting_boundary" if service.thread and service.thread.is_alive() else "disconnected"
        await websocket.send_json({"type": "status", "exchange": exchange, "contract": contract, "status": state})
        bar = service.bars.get(symbol)
        if bar and state != "disconnected" and symbol in service.symbols and _is_current_realtime_bar(bar):
            data = service._bar_data(bar)
            if interval_seconds != 300:
                data = await _live_period_data(websocket, symbol, interval_seconds, data)
            if data:
                await websocket.send_json(jsonable_encoder({"type": "kline", "exchange": exchange, "contract": contract, "data": data}))
        while True:
            pending_event = asyncio.create_task(queue.get())
            done, _ = await asyncio.wait({receiver, pending_event}, return_when=asyncio.FIRST_COMPLETED)
            if receiver in done:
                pending_event.cancel()
                message = receiver.result()
                if message["type"] == "websocket.disconnect":
                    break
                receiver = asyncio.create_task(websocket.receive())
                if pending_event not in done:
                    continue
            event = pending_event.result()
            if interval_seconds != 300 and event.get("type") in ("kline", "completed"):
                data = await _live_period_data(websocket, symbol, interval_seconds, event["data"])
                if data is None:
                    continue
                event = {**event, "data": data}
            event = {key: value for key, value in event.items() if key != "symbol"}
            await websocket.send_json(jsonable_encoder({**event, "exchange": exchange, "contract": contract}))
            if event.get("status") == "resync_required":
                await websocket.close(code=1013)
                return
    except WebSocketDisconnect:
        pass
    finally:
        receiver.cancel()
        if pending_event:
            pending_event.cancel()
        service.listeners[symbol].discard(queue)
        if not service.listeners[symbol]:
            del service.listeners[symbol]


def _data_provider(request: Request) -> DataProvider:
    try:
        return request.app.state.data_provider
    except AttributeError as exc:
        raise RuntimeError("Data provider is not initialized") from exc


@router.get("/contracts", summary="读取已同步的期货合约")
async def get_active_futures(session: AsyncSession = Depends(get_mysql_session)) -> list[dict[str, Any]]:
    return await list_instruments(session)


@router.post("/contracts/sync", summary="同步期货合约信息")
async def sync_futures(request: Request, session: AsyncSession = Depends(get_mysql_session)) -> dict[str, int]:
    async with request.app.state.instrument_sync_lock:
        try:
            instruments = await run_in_threadpool(_data_provider(request).get_active_futures)
            await replace_active_instruments(session, instruments)
            await session.commit()
        except Exception as exc:
            await session.rollback()
            logger.exception("Failed to synchronize futures instruments")
            raise HTTPException(502, "合约同步失败，请检查天勤连接和后端日志") from exc
    return {"synced": len(instruments)}


@router.get("/klines")
async def get_klines(
    request: Request,
    exchange: str = Query(..., min_length=1, max_length=32, pattern=r"^[^.\s]+$"),
    contract: str = Query(..., min_length=1, max_length=95, pattern=r"^[^.\s]+$"),
    interval_seconds: int = Query(..., gt=0, description="K 线周期，单位为秒"),
    data_length: int = Query(500, gt=0, le=10000, description="返回的 K 线数量"),
    complete_only: bool = Query(False, description="只返回已完成的周期"),
    session: AsyncSession = Depends(get_mysql_session),
) -> list[KlineData]:
    bars_per_candle = {900: 3, 1800: 6, 3600: 12, 10800: 36}.get(interval_seconds)
    if interval_seconds != 300 and bars_per_candle is None:
        raise HTTPException(400, "目前支持 5 分钟、15 分钟、30 分钟、1 小时和 3 小时 K 线")
    try:
        make_symbol(exchange, contract)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if interval_seconds == 300:
        return await get_stored_klines(session, exchange, contract, data_length)
    rows = await get_aggregation_klines(session, exchange, contract, data_length * bars_per_candle + 200)
    return aggregate_by_count(rows, bars_per_candle, data_length, complete_only=complete_only)


@router.get("/klines/review", summary="按交易时间读取复盘区间及成交所在 K 线")
async def get_review_window(
    exchange: str, contract: str, interval_seconds: int,
    open_time: datetime, close_time: datetime | None = None,
    range_start: datetime | None = None, range_end: datetime | None = None,
    session: AsyncSession = Depends(get_mysql_session),
) -> ReviewWindow:
    try:
        make_symbol(exchange, contract)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if interval_seconds not in (300, 900, 1800, 3600, 10800):
        raise HTTPException(400, "不支持该复盘周期")

    def local(value: datetime) -> datetime:
        return value.astimezone(BEIJING) if value.tzinfo else value.replace(tzinfo=BEIJING)

    opened = local(open_time)
    closed = local(close_time) if close_time else None
    if closed and closed < opened:
        raise HTTPException(422, "平仓时间不能早于开仓时间")
    factor = interval_seconds // 300
    first = min(opened, local(range_start)) if range_start else opened
    last = max(closed or opened, local(range_end)) if range_end else closed
    rows = await get_review_klines(session, exchange, contract, factor, first, last)
    return review_window(rows, factor, opened, closed)
