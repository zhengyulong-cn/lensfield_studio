from contextlib import contextmanager
from threading import RLock

from tqsdk import TqApi, TqAuth

from app.config import get_settings


def _auth() -> TqAuth:
    settings = get_settings()
    if not settings.tqsdk_username or not settings.tqsdk_password:
        raise RuntimeError("请配置 TQSDK_USERNAME 和 TQSDK_PASSWORD")
    return TqAuth(settings.tqsdk_username, settings.tqsdk_password)

class TqSdkClientManager:
    def __init__(self):
        self._api: TqApi | None = None
        # TqApi 在所有请求间共享，因此对其访问需进行序列化处理。
        # 此处使用 RLock 是因为 session() 方法可能在已持有锁的情况下再次调用 start() 方法。
        self._lock = RLock()

    def start(self) -> None:
        with self._lock:
            if self._api is not None:
                return
            self._api = TqApi(
                web_gui=False,
                auth=_auth(),
            )

    def close(self) -> None:
        with self._lock:
            if self._api is None:
                return
            self._api.close()
            self._api = None

    @contextmanager
    def session(self):
        # 确保在整个使用区块内保持同一把锁的持有，这样并发请求就不会同时操作共享的 TqApi 实例。
        with self._lock:
            if self._api is None:
                self.start()
            if self._api is None:
                raise RuntimeError("初始化TqApi客户端失败")
            yield self._api

    @contextmanager
    def temporary_session(self):
        api: TqApi | None = None
        try:
            api = TqApi(
                web_gui=False,
                auth=_auth(),
            )
            yield api
        finally:
            if api is not None:
                api.close()


tqsdk_client_manager = TqSdkClientManager()
