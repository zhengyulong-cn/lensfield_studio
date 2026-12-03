"""Manual historical market-data synchronization."""

from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import list_contracts, save_klines, split_symbol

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


@router.post("/sync")
async def sync_klines(body: SyncRequest, request: Request, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    try:
        rows = await run_in_threadpool(request.app.state.data_provider.get_kline_data, body.symbol, 300, body.data_length)
    except Exception as exc:
        import logging
        logging.getLogger(__name__).exception("History sync failed for %s", body.symbol)
        raise HTTPException(status_code=502, detail="天勤 K 线获取失败，请检查合约、账号和网络") from exc
    cutoff = datetime.now(timezone.utc)
    completed = [row for row in rows if row.start_time is not None and row.date_time <= cutoff]
    count = await save_klines(session, body.symbol, completed)
    await session.commit()
    await request.app.state.realtime.synchronized(body.symbol)
    return {"symbol": body.symbol, "interval_seconds": 300, "processed": count}


@router.get("/contracts")
async def contracts(session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    rows = await list_contracts(session)
    return [{"symbol": f'{r["exchange"]}.{r["contract"]}', "exchange": r["exchange"], "contract": r["contract"], "count": r["count"],
             "first": r["first"].replace(tzinfo=BEIJING),
             "last": r["last"].replace(tzinfo=BEIJING)} for r in rows]
