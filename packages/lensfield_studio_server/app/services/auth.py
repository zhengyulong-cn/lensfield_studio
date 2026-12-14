"""Single-operator credentials and opaque Redis sessions."""

import asyncio
import hashlib
import secrets
from dataclasses import dataclass

from cryptography.exceptions import InvalidKey
from cryptography.hazmat.primitives.kdf.argon2 import Argon2id
from redis.asyncio import Redis
from starlette.concurrency import run_in_threadpool

from app.config import Settings


def hash_password(password: str) -> str:
    return Argon2id(
        salt=secrets.token_bytes(16), length=32, iterations=3, lanes=1, memory_cost=65536
    ).derive_phc_encoded(password.encode())


def _verify(password: str, encoded: str) -> bool:
    try:
        Argon2id.verify_phc_encoded(password.encode(), encoded)
    except (InvalidKey, ValueError):
        return False
    return True


@dataclass(frozen=True)
class Session:
    key: str
    csrf_token: str


class AuthService:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.cookie = "__Host-lensfield" if settings.auth_origin else "lensfield_local"
        self.ttl = settings.session_expire_days * 86400
        self._hash = settings.auth_password_hash.get_secret_value()
        # Rotating credentials invalidates sessions on every device.
        version = hashlib.sha256(
            f"{settings.auth_origin}\0{settings.auth_username}\0{self._hash}".encode()
        ).hexdigest()
        self._prefix = f"auth:{version}:"
        self._slots = asyncio.Semaphore(2)

    @property
    def configured(self) -> bool:
        return bool(self.settings.auth_username and self._hash.startswith("$argon2id$"))

    async def verify(self, username: str, password: str) -> bool:
        async with self._slots:
            valid = await run_in_threadpool(_verify, password, self._hash)
        return valid and secrets.compare_digest(username.encode(), self.settings.auth_username.encode())

    def session_key(self, token: str) -> str:
        return self._prefix + "session:" + hashlib.sha256(token.encode()).hexdigest()

    async def read(self, redis: Redis, token: str | None) -> Session | None:
        if not self.configured or not token or len(token) != 43:
            return None
        key = self.session_key(token)
        csrf = await redis.get(key)
        return Session(key, csrf) if csrf else None

    async def issue(self, redis: Redis, previous: Session | None, address: str) -> tuple[str, Session]:
        token = secrets.token_urlsafe(32)
        session = Session(self.session_key(token), secrets.token_urlsafe(32))
        async with redis.pipeline() as pipe:
            if previous:
                pipe.delete(previous.key)
            pipe.set(session.key, session.csrf_token, ex=self.ttl)
            pipe.delete(self._prefix + "attempts:" + address)
            await pipe.execute()
        return token, session

    async def login_delay(self, redis: Redis, address: str) -> int:
        # Count attempts atomically, including simultaneous requests. Never bind a session to IP.
        key = self._prefix + "attempts:" + address
        async with redis.pipeline() as pipe:
            pipe.incr(key)
            pipe.expire(key, 900, nx=True)
            pipe.ttl(key)
            count, _, ttl = await pipe.execute()
        return max(1, ttl) if count > 10 else 0
