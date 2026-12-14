"""Authenticate before parsing HTTP bodies and before accepting a WebSocket."""

import asyncio
import re
import secrets
from contextlib import suppress

from redis.exceptions import RedisError
from starlette.datastructures import MutableHeaders
from starlette.requests import HTTPConnection
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import Settings
from app.services.auth import AuthService, Session

LOGIN = "/api/v1/auth/login"
LOGOUT = "/api/v1/auth/logout"
LOCAL_HOST = r"(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?"
CHECK_INTERVAL = 30


def local_request(conn: HTTPConnection) -> bool:
    return bool(
        conn.client and conn.client.host in {"127.0.0.1", "::1"}
        and re.fullmatch(LOCAL_HOST, conn.headers.get("host", ""))
        and not any(key in conn.headers for key in ("forwarded", "x-forwarded-for", "x-forwarded-host"))
    )


class SessionMiddleware:
    def __init__(self, app: ASGIApp, settings: Settings):
        self.app = app
        self.auth = AuthService(settings)

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] not in {"http", "websocket"} or scope["path"] == "/health":
            return await self.app(scope, receive, send)

        conn = HTTPConnection(scope)
        ws = scope["type"] == "websocket"
        write = not ws and scope["method"] not in {"GET", "HEAD", "OPTIONS"}
        settings = self.auth.settings
        origin = conn.headers.get("origin", "")
        path = scope["path"]

        async def reject(status: int, code: str, message: str):
            if ws:
                await send({"type": "websocket.close", "code": 1008})
            else:
                response = JSONResponse(
                    {"code": code, "message": message}, status_code=status,
                    headers={"Cache-Control": "no-store"},
                )
                await response(scope, receive, send)

        if not settings.auth_origin and not local_request(conn):
            return await reject(403, "local_only", "远程访问需配置 HTTPS 站点")
        if ws or write:
            trusted = (origin == settings.auth_origin if settings.auth_origin
                       else re.fullmatch(f"http://{LOCAL_HOST}", origin))
            if not trusted:
                return await reject(403, "invalid_origin", "请求来源不受信任")
        if path == LOGIN and conn.headers.get("content-type", "").split(";")[0].strip() != "application/json":
            return await reject(415, "invalid_content_type", "登录请求须使用 JSON")

        session = None
        if settings.auth_enabled:
            try:
                session = await self.auth.read(conn.app.state.redis, conn.cookies.get(self.auth.cookie))
            except RedisError:
                return await reject(503, "auth_unavailable", "登录服务暂不可用，请重试")
            if not session and path not in {LOGIN, LOGOUT}:
                return await reject(401, "session_invalid", "请重新登录")
            if write and session and path != LOGIN:
                token = conn.headers.get("x-csrf-token", "")
                if not secrets.compare_digest(token.encode(), session.csrf_token.encode()):
                    return await reject(403, "csrf_invalid", "登录状态已变更，请刷新后重试")

        conn.state.auth = self.auth
        conn.state.session = session
        if ws and session:
            return await self.serve_socket(conn, session, receive, send)

        async def no_store(message: Message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["Cache-Control"] = "private, no-store"
            await send(message)

        await self.app(scope, receive, no_store)

    async def serve_socket(self, conn: HTTPConnection, session: Session, receive: Receive, send: Send):
        stream = asyncio.create_task(self.app(conn.scope, receive, send))
        try:
            while not stream.done():
                done, _ = await asyncio.wait({stream}, timeout=CHECK_INTERVAL)
                if done:
                    break
                try:
                    remaining = await conn.app.state.redis.ttl(session.key)
                    code = 4401
                except RedisError:
                    remaining, code = 0, 1013
                if remaining <= 0 and not stream.done():
                    await send({"type": "websocket.close", "code": code})
                    return
            await stream
        finally:
            if not stream.done():
                stream.cancel()
                with suppress(asyncio.CancelledError):
                    await stream
