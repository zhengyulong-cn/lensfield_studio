"""Manual historical market-data synchronization."""

from datetime import datetime, timedelta, timezone
import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import delete_contract_klines, list_contracts, save_klines, split_symbol
from app.infrastructure.watchlist_repository import get_lists

router = APIRouter(prefix="/market-data", tags=["market-data"])
BEIJING = timezone(timedelta(hours=8))


class SyncRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=128, pattern=r"^\S+$")
    data_length: int = Field(default=1000, ge=1, le=10000)

    @field_validator("symbol")
    @classmethod
    def validate_symbol(cls, value: str) -> str:
        split_symbol(value)
        return value


class BatchSyncRequest(BaseModel):
    symbols: list[str] = Field(min_length=1, max_length=200)
    data_length: int = Field(default=1000, ge=1, le=10000)

    @field_validator("symbols")
    @classmethod
    def validate_symbols(cls, values: list[str]) -> list[str]:
        unique = list(dict.fromkeys(values))
        for value in unique:
            split_symbol(value)
        return unique


@router.post("/sync")
async def sync_klines(body: SyncRequest, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    return await _sync_one(body.symbol, body.data_length, request, session)


async def _sync_one(symbol: str, data_length: int, request: Request, session: AsyncSession) -> dict:
    try:
        rows = await run_in_threadpool(request.app.state.data_provider.get_kline_data, symbol, 300, data_length)
    except Exception as exc:
        import logging
        logging.getLogger(__name__).exception("History sync failed for %s", symbol)
        raise HTTPException(status_code=502, detail="天勤 K 线获取失败，请检查合约、账号和网络") from exc
    cutoff = datetime.now(timezone.utc)
    completed = [row for row in rows if row.start_time is not None and row.date_time <= cutoff]
    count = await save_klines(session, symbol, completed)
    await session.commit()
    await request.app.state.realtime.synchronized(symbol)
    return {"symbol": symbol, "interval_seconds": 300, "processed": count}


@router.get("/watchlist-contracts")
async def watchlist_contracts(session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    return await get_lists(session)


@router.post("/sync-batch")
async def sync_batch(body: BatchSyncRequest, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    results = []
    for symbol in body.symbols:
        try:
            results.append(await _sync_one(symbol, body.data_length, request, session))
        except HTTPException as exc:
            results.append({"symbol": symbol, "error": exc.detail})
        except Exception:
            import logging
            await session.rollback()
            logging.getLogger(__name__).exception("Sync failed for %s", symbol)
            results.append({"symbol": symbol, "error": "同步失败，请检查后端日志"})
    return {"processed_symbols": results}


@router.post("/contracts/{symbol:path}/update")
async def update_contract(symbol: str, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    try:
        split_symbol(symbol)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return await _sync_one(symbol, 10000, request, session)


@router.delete("/contracts/{symbol:path}")
async def delete_contract(symbol: str, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    try:
        split_symbol(symbol)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    realtime = request.app.state.realtime
    async with realtime.symbol_locks.setdefault(symbol, asyncio.Lock()):
        realtime.disable_symbol(symbol)
        try:
            deleted = await delete_contract_klines(session, symbol)
            await session.commit()
        except Exception:
            await session.rollback()
            realtime.disabled_symbols.discard(symbol)
            await realtime.refresh_symbols()
            raise
    await request.app.state.realtime.refresh_symbols()
    return {"symbol": symbol, "deleted": deleted}


@router.get("/contracts")
async def contracts(session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    rows = await list_contracts(session)
    return [{"symbol": f'{r["exchange"]}.{r["contract"]}', "exchange": r["exchange"], "contract": r["contract"], "count": r["count"],
             "first": r["first"].replace(tzinfo=BEIJING),
             "last": r["last"].replace(tzinfo=BEIJING)} for r in rows]
