"""应用路由中心。

外部只需要引用 ``router``，各业务路由在这里统一挂载。
"""

from fastapi import APIRouter

from app.routers.futures import router as futures_router

router = APIRouter(prefix="/api/v1")
router.include_router(futures_router)

__all__ = ["router"]
