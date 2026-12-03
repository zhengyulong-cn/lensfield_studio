"""期货行情接口。"""

from fastapi import APIRouter, Query, Request, Depends, HTTPException, WebSocket, WebSocketDisconnect
import asyncio
import json
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.services.data_provider.data_provider import DataProvider
from app.services.data_provider.data_models import KlineData
from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import get_aggregation_klines, get_klines as get_stored_klines, split_symbol
from app.services.kline_aggregation import aggregate_by_count

router = APIRouter(prefix="/futures", tags=["futures"])


@router.websocket("/stream")
async def stream_futures(websocket: WebSocket, symbol: str):
    try:
        split_symbol(symbol)
    except ValueError:
        await websocket.close(code=1008)
        return
    await websocket.accept()
    service = websocket.app.state.realtime
    queue = asyncio.Queue(maxsize=256)
    service.listeners.setdefault(symbol, set()).add(queue)
    receiver = asyncio.create_task(websocket.receive())
    try:
        latest = await service.redis.get(f"market:tqsdk:tick:last:{symbol}")
        if latest:
            await websocket.send_json(json.loads(latest))
        state = "sync_required" if symbol not in service.symbols else "waiting_boundary" if service.thread and service.thread.is_alive() else "disconnected"
        await websocket.send_json({"type": "status", "symbol": symbol, "status": state})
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
            await websocket.send_json(event)
            if event.get("status") == "resync_required":
                await websocket.close(code=1013)
                return
    except WebSocketDisconnect:
        pass
    finally:
        receiver.cancel()
        service.listeners[symbol].discard(queue)
        if not service.listeners[symbol]:
            del service.listeners[symbol]


def _data_provider(request: Request) -> DataProvider:
    try:
        return request.app.state.data_provider
    except AttributeError as exc:
        raise RuntimeError("Data provider is not initialized") from exc


@router.get("/contracts", summary="获取未到期的国内期货合约")
async def get_active_futures(request: Request) -> list[str]:
    return await run_in_threadpool(_data_provider(request).get_active_futures)


@router.get("/klines")
async def get_klines(
    request: Request,
    symbol: str = Query(..., min_length=1, pattern=r"^\S+$", description="期货合约代码，例如 DCE.jm2701"),
    interval_seconds: int = Query(..., gt=0, description="K 线周期，单位为秒"),
    data_length: int = Query(500, gt=0, le=10000, description="返回的 K 线数量"),
    session: AsyncSession = Depends(get_mysql_session),
) -> list[KlineData]:
    bars_per_candle = {900: 3, 1800: 6, 3600: 12, 10800: 36}.get(interval_seconds)
    if interval_seconds != 300 and bars_per_candle is None:
        raise HTTPException(400, "目前支持 5 分钟、15 分钟、30 分钟、1 小时和 3 小时 K 线")
    try:
        split_symbol(symbol)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if interval_seconds == 300:
        return await get_stored_klines(session, symbol, data_length)
    rows = await get_aggregation_klines(session, symbol, data_length * bars_per_candle + 200)
    return aggregate_by_count(rows, bars_per_candle, data_length)
