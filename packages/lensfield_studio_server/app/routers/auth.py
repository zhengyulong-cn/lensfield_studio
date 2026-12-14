"""Single-user authentication endpoints."""

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from redis.exceptions import RedisError

from app.middlewares.exceptions import AppError
from app.services.auth import AuthService, Session

router = APIRouter(prefix="/auth", tags=["auth"])


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=1, max_length=64)
    password: SecretStr = Field(min_length=1, max_length=128)


def identity(auth: AuthService, session: Session | None):
    return {
        "username": auth.settings.auth_username if session else None,
        "csrf_token": session.csrf_token if session else None,
        "auth_enabled": auth.settings.auth_enabled,
    }


@router.get("/me")
async def me(request: Request):
    return identity(request.state.auth, request.state.session)


@router.post("/login")
async def login(request: Request, body: Credentials, response: Response):
    auth: AuthService = request.state.auth
    if not auth.settings.auth_enabled:
        return identity(auth, None)
    if not auth.configured:
        raise AppError(
            "工作台尚未设置登录凭据。请在服务端目录执行 uv run python -m app.setup_auth 后重启服务。",
            503,
            "auth_not_configured",
        )
    redis = request.app.state.redis
    address = request.client.host if request.client else "unknown"
    try:
        delay = await auth.login_delay(redis, address)
        if delay:
            return JSONResponse(
                {"code": "rate_limited", "message": f"尝试次数过多，请在 {delay} 秒后重试"},
                status_code=429, headers={"Retry-After": str(delay)},
            )
        if not await auth.verify(body.username.strip(), body.password.get_secret_value()):
            raise AppError("用户名或密码错误", 401, "invalid_credentials")
        token, session = await auth.issue(redis, request.state.session, address)
    except RedisError as exc:
        raise AppError("登录服务暂不可用，请稍后重试", 503, "auth_unavailable") from exc
    response.set_cookie(
        auth.cookie, token, max_age=auth.ttl, path="/", httponly=True,
        secure=bool(auth.settings.auth_origin), samesite="lax",
    )
    return identity(auth, session)


@router.post("/logout", status_code=204)
async def logout(request: Request):
    auth: AuthService = request.state.auth
    session: Session | None = request.state.session
    if session:
        try:
            await request.app.state.redis.delete(session.key)
        except RedisError as exc:
            raise AppError("退出尚未确认，请重试", 503, "auth_unavailable") from exc
    response = Response(status_code=204)
    response.delete_cookie(
        auth.cookie, path="/", httponly=True, secure=bool(auth.settings.auth_origin), samesite="lax",
    )
    return response
