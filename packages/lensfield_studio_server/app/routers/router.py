"""应用路由中心。

外部只需要引用 ``router``，各业务路由在这里统一挂载。
"""

from fastapi import APIRouter

from app.routers.futures import router as futures_router
from app.routers.data_management import router as data_management_router
from app.routers.watchlists import router as watchlists_router
from app.routers import accounts, alerts, auth, drawings, review_journals, trade_records, uploads

router = APIRouter(prefix="/api/v1")
router.include_router(auth.router)
router.include_router(alerts.router)
router.include_router(drawings.router)
router.include_router(futures_router)
router.include_router(data_management_router)
router.include_router(watchlists_router)
router.include_router(uploads.router)
router.include_router(accounts.router)
router.include_router(trade_records.router)
router.include_router(review_journals.router)

__all__ = ["router"]
