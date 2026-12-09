"""Manual historical market-data synchronization."""

from datetime import datetime, timedelta, timezone
import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from starlette.concurrency import run_in_threadpool

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import delete_contract_klines, list_contracts, save_klines
from app.infrastructure.watchlist_repository import get_lists
from app.infrastructure.future_instrument_repository import future_instruments

router = APIRouter(prefix="/market-data", tags=["market-data"])
BEIJING = timezone(timedelta(hours=8))


class SyncRequest(BaseModel):
    exchange: str = Field(min_length=1, max_length=32, pattern=r"^[^.\s]+$")
    contract: str = Field(min_length=1, max_length=95, pattern=r"^[^.\s]+$")
    data_length: int = Field(default=1000, ge=1, le=10000)

class BatchSyncRequest(BaseModel):
    contracts: list[SyncRequest] = Field(min_length=1, max_length=200)
    data_length: int = Field(default=1000, ge=1, le=10000)


class RealtimeSetting(BaseModel):
    enabled: bool



@router.post("/sync")
async def sync_klines(body: SyncRequest, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    return await _sync_one(body.exchange, body.contract, body.data_length, request, session)


async def _sync_one(exchange: str, contract: str, data_length: int, request: Request, session: AsyncSession) -> dict:
    try:
        rows = await run_in_threadpool(request.app.state.data_provider.get_kline_data, exchange, contract, 300, data_length)
    except Exception as exc:
        import logging
        logging.getLogger(__name__).exception("History sync failed for %s.%s", exchange, contract)
        raise HTTPException(status_code=502, detail="天勤 K 线获取失败，请检查合约、账号和网络") from exc
    cutoff = datetime.now(timezone.utc)
    completed = [row for row in rows if row.start_time is not None and row.date_time <= cutoff]
    count = await save_klines(session, exchange, contract, completed)
    await session.commit()
    symbol = f"{exchange}.{contract}"
    await request.app.state.realtime.synchronized(symbol)
    return {"exchange": exchange, "contract": contract, "interval_seconds": 300, "processed": count}


@router.get("/watchlist-contracts")
async def watchlist_contracts(session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    return await get_lists(session)


@router.post("/sync-batch")
async def sync_batch(body: BatchSyncRequest, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    results = []
    for ref in body.contracts:
        try:
            results.append(await _sync_one(ref.exchange, ref.contract, body.data_length, request, session))
        except HTTPException as exc:
            results.append({"exchange": ref.exchange, "contract": ref.contract, "error": exc.detail})
        except Exception:
            import logging
            await session.rollback()
            logging.getLogger(__name__).exception("Sync failed for %s %s", ref.exchange, ref.contract)
            results.append({"exchange": ref.exchange, "contract": ref.contract, "error": "同步失败，请检查后端日志"})
    return {"processed_contracts": results}


@router.post("/contracts/{exchange}/{contract}/update")
async def update_contract(exchange: str, contract: str, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    return await _sync_one(exchange, contract, 10000, request, session)


@router.delete("/contracts/{exchange}/{contract}")
async def delete_contract(exchange: str, contract: str, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    symbol = f"{exchange}.{contract}"
    realtime = request.app.state.realtime
    async with realtime.symbol_locks.setdefault(symbol, asyncio.Lock()):
        realtime.disable_symbol(symbol)
        try:
            deleted = await delete_contract_klines(session, exchange, contract)
            await session.commit()
        except Exception:
            await session.rollback()
            realtime.disabled_symbols.discard(symbol)
            await realtime.refresh_symbols()
            raise
    await request.app.state.realtime.refresh_symbols()
    return {"exchange": exchange, "contract": contract, "deleted": deleted}


@router.get("/contracts")
async def contracts(session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    rows = await list_contracts(session)
    return [{"exchange": r["exchange"], "contract": r["contract"], "count": r["count"], "realtime_enabled": r["realtime_enabled"],
             "first": r["first"].replace(tzinfo=BEIJING),
             "last": r["last"].replace(tzinfo=BEIJING)} for r in rows]


@router.patch("/contracts/{exchange}/{contract}/realtime")
async def set_realtime(exchange: str, contract: str, body: RealtimeSetting, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    exists = (await session.execute(select(future_instruments.c.exchange).where(
        future_instruments.c.exchange == exchange, future_instruments.c.contract == contract,
    ))).scalar_one_or_none()
    if exists is None:
        raise HTTPException(404, "合约信息不存在，请先同步合约列表")
    await session.execute(update(future_instruments).where(
        future_instruments.c.exchange == exchange, future_instruments.c.contract == contract,
    ).values(realtime_enabled=body.enabled))
    await session.commit()
    await request.app.state.realtime.set_realtime_enabled(f"{exchange}.{contract}", body.enabled)
    return {"exchange": exchange, "contract": contract, "realtime_enabled": body.enabled}
