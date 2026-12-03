"""期货行情接口。"""

from fastapi import APIRouter, Query, Request
from starlette.concurrency import run_in_threadpool

from app.services.data_provider.data_provider import DataProvider
from app.services.data_provider.data_models import KlineData

router = APIRouter(prefix="/futures", tags=["futures"])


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
) -> list[KlineData]:
    provider = _data_provider(request)
    return await run_in_threadpool(provider.get_kline_data, symbol, interval_seconds, data_length)
