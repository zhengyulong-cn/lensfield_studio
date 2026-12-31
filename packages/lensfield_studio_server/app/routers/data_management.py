"""Manual historical market-data synchronization."""

import logging
import asyncio
from functools import partial
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import BEIJING, delete_contract_klines, save_klines
from app.infrastructure.market_data_repository import (
    instrument_has_history,
    list_contracts,
    update_realtime_setting,
)
from app.infrastructure.watchlist_repository import get_lists
from app.infrastructure.future_instrument_repository import replace_active_instruments

router = APIRouter(prefix="/market-data", tags=["market-data"])
logger = logging.getLogger(__name__)
Session = Annotated[AsyncSession, Depends(get_mysql_session)]
INTERVAL_SECONDS = 300
MAX_BARS = 10000


class ContractRef(BaseModel):
    exchange: str = Field(min_length=1, max_length=32, pattern=r"^[^.\s]+$")
    contract: str = Field(min_length=1, max_length=95, pattern=r"^[^.\s]+$")


class SyncRequest(ContractRef):
    data_length: int = Field(default=1000, ge=1, le=MAX_BARS)


class BatchSyncRequest(BaseModel):
    contracts: list[ContractRef] = Field(min_length=1, max_length=200)
    data_length: int = Field(default=1000, ge=1, le=MAX_BARS)


class RealtimeSetting(BaseModel):
    enabled: bool


class StartSyncJob(BaseModel):
    kind: str = Field(pattern=r"^(catalogue|klines)$")
    contracts: list[ContractRef] = Field(default_factory=list, max_length=10000)
    data_length: int = Field(default=MAX_BARS, ge=1, le=MAX_BARS)


@router.get('/sync-jobs/latest')
async def latest_sync_job(request: Request):
    return {'job': request.app.state.sync_jobs.snapshot()}


@router.post('/sync-jobs', status_code=202)
async def start_sync_job(body: StartSyncJob, request: Request):
    if body.kind == 'klines' and not body.contracts:
        raise HTTPException(422, '请选择需要更新的合约')
    refs = list({(ref.exchange, ref.contract): ref for ref in body.contracts}.values())
    app = request.app

    async def run(job: dict):
        if body.kind == 'catalogue':
            loop = asyncio.get_running_loop()

            def update_progress(done: int, total: int):
                def update():
                    if job['status'] == 'running' and job['phase'] == 'fetching':
                        job['processed'], job['total'] = done, total
                loop.call_soon_threadsafe(update)

            job['phase'] = 'fetching'
            async with app.state.instrument_sync_lock:
                instruments = await run_in_threadpool(partial(app.state.data_provider.get_active_futures, progress=update_progress))
                job['phase'] = 'saving'
                job['total'] = len(instruments)
                job['processed'] = len(instruments)
                async with app.state.mysql_session_factory() as session:
                    await replace_active_instruments(session, instruments)
                    await session.commit()
                job['succeeded'] = len(instruments)
            return

        job['phase'] = 'updating'
        async with app.state.mysql_session_factory() as session:
            for ref in refs:
                job['current'] = f'{ref.exchange}.{ref.contract}'
                try:
                    await _sync_one(ref.exchange, ref.contract, body.data_length, request, session)
                    job['succeeded'] += 1
                except Exception as exc:
                    await session.rollback()
                    logger.exception('Background sync failed for %s', job['current'])
                    detail = exc.detail if isinstance(exc, HTTPException) else '同步失败，请检查后端日志'
                    job['failed'] += 1
                    job['failures'].append(f"{job['current']}：{detail}")
                finally:
                    job['processed'] += 1
        if job['succeeded']:
            job['phase'] = 'refreshing'
            try:
                await app.state.realtime.refresh_symbols()
            except Exception:
                logger.exception('Subscription refresh failed after background sync')

    try:
        return app.state.sync_jobs.start(body.kind, len(refs) if body.kind == 'klines' else None, run)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc


async def _sync_one(
    exchange: str, contract: str, data_length: int, request: Request, session: AsyncSession,
) -> dict:
    try:
        rows = await run_in_threadpool(
            request.app.state.data_provider.get_kline_data,
            exchange, contract, INTERVAL_SECONDS, data_length,
        )
    except Exception as exc:
        logger.exception("History sync failed for %s.%s", exchange, contract)
        raise HTTPException(502, "天勤 K 线获取失败，请检查合约、账号和网络") from exc

    cutoff = datetime.now(timezone.utc)
    completed = [row for row in rows if row.start_time is not None and row.date_time <= cutoff]
    realtime = request.app.state.realtime
    symbol = f"{exchange}.{contract}"
    async with realtime.symbol_lock(symbol):
        count = await save_klines(session, exchange, contract, completed)
        await session.commit()
        realtime.mark_synchronized(symbol)
    return {
        "exchange": exchange, "contract": contract,
        "interval_seconds": INTERVAL_SECONDS, "processed": count,
    }


@router.post("/sync")
async def sync_klines(body: SyncRequest, request: Request, session: Session):
    result = await _sync_one(body.exchange, body.contract, body.data_length, request, session)
    await request.app.state.realtime.refresh_symbols()
    return result


@router.post("/contracts/{exchange}/{contract}/update")
async def update_contract(exchange: str, contract: str, request: Request, session: Session):
    result = await _sync_one(exchange, contract, MAX_BARS, request, session)
    await request.app.state.realtime.refresh_symbols()
    return result


@router.post("/sync-batch")
async def sync_batch(body: BatchSyncRequest, request: Request, session: Session):
    results = []
    for ref in body.contracts:
        try:
            result = await _sync_one(ref.exchange, ref.contract, body.data_length, request, session)
        except HTTPException as exc:
            result = {**ref.model_dump(), "error": exc.detail}
        except Exception:
            await session.rollback()
            logger.exception("Sync failed for %s.%s", ref.exchange, ref.contract)
            result = {**ref.model_dump(), "error": "同步失败，请检查后端日志"}
        results.append(result)

    if any("error" not in result for result in results):
        try:
            await request.app.state.realtime.refresh_symbols()
        except Exception:
            # Data is already committed. The periodic subscription refresh will retry.
            logger.exception("Subscription refresh failed after batch sync")
    return {"processed_contracts": results}


@router.delete("/contracts/{exchange}/{contract}")
async def delete_contract(exchange: str, contract: str, request: Request, session: Session):
    symbol = f"{exchange}.{contract}"
    realtime = request.app.state.realtime
    async with realtime.symbol_lock(symbol):
        realtime.disable_symbol(symbol)
        try:
            deleted = await delete_contract_klines(session, exchange, contract)
            await session.commit()
        except Exception:
            await session.rollback()
            realtime.disabled_symbols.discard(symbol)
            await realtime.refresh_symbols()
            raise
    await realtime.refresh_symbols()
    return {"exchange": exchange, "contract": contract, "deleted": deleted}


@router.get("/watchlist-contracts")
async def watchlist_contracts(session: Session):
    return await get_lists(session)


@router.get("/contracts")
async def contracts(session: Session):
    rows = await list_contracts(session)
    return [
        {
            "exchange": row["exchange"],
            "contract": row["contract"],
            "count": row["count"],
            "realtime_enabled": row["realtime_enabled"],
            "contractName": row.get("contract_name"),
            "price_tick": row.get("price_tick"),
            "tick_value": row.get("tick_value"),
            "first": row["first"].replace(tzinfo=BEIJING),
            "last": row["last"].replace(tzinfo=BEIJING),
        }
        for row in rows
    ]


@router.patch("/contracts/{exchange}/{contract}/realtime")
async def set_realtime(
    exchange: str, contract: str, body: RealtimeSetting, request: Request, session: Session,
):
    symbol = f"{exchange}.{contract}"
    realtime = request.app.state.realtime
    async with realtime.symbol_lock(symbol):
        has_history = await instrument_has_history(session, exchange, contract)
        if has_history is None:
            raise HTTPException(404, "合约信息不存在，请先同步合约列表")
        if body.enabled and not has_history:
            raise HTTPException(409, "请先更新该合约的 5 分钟 K 线")
        await update_realtime_setting(session, exchange, contract, body.enabled)
        await session.commit()
        await realtime.set_realtime_enabled(symbol, body.enabled)
    return {"exchange": exchange, "contract": contract, "realtime_enabled": body.enabled}
