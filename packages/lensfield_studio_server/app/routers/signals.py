"""Technical signal scanning endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import get_aggregation_klines
from app.infrastructure.watchlist_repository import get_watchlist_symbols
from app.services.kline_aggregation import aggregate_by_count
from app.services.signal_scanner import scan_bars

router = APIRouter(prefix="/signals", tags=["signals"])


class ScanRequest(BaseModel):
    watchlist_id: int = Field(gt=0)
    data_length: int = Field(default=600, ge=200, le=2000)


@router.post("/scan")
async def scan_signals(body: ScanRequest, session: Annotated[AsyncSession, Depends(get_mysql_session)]):
    symbols = await get_watchlist_symbols(session, body.watchlist_id)
    if symbols is None:
        raise HTTPException(404, "自选列表不存在")
    results = []
    for symbol in symbols:
        rows = await get_aggregation_klines(session, symbol, body.data_length * 6 + 500)
        bars = aggregate_by_count(rows, 6, body.data_length)
        results.append(scan_bars(symbol, bars))
    return jsonable_encoder({"watchlist_id": body.watchlist_id, "results": results})
