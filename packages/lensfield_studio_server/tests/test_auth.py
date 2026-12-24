"""Single-user authentication against an isolated session store."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

from fastapi import FastAPI, WebSocket
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from redis.exceptions import ConnectionError as RedisConnectionError
from starlette.websockets import WebSocketDisconnect

from app.config import Settings
from app.infrastructure.dependencies import get_mysql_session
from app.middlewares.auth import SessionMiddleware
from app.middlewares.exceptions import register_exception_handlers
from app.routers.router import router
from app.services.auth import hash_password, _verify
from app.setup_auth import main

ORIGIN = "https://studio.example.com"
AUTH = "/api/v1/auth"
LOGIN = {"username": "tester", "password": "local-only-test-password"}


class Store:
    def __init__(self):
        self.data = {}
        self.expiry = {}

    async def get(self, key):
        return self.data.get(key)

    async def ttl(self, key):
        return self.expiry.get(key, -2)

    async def delete(self, key):
        self.data.pop(key, None)
        self.expiry.pop(key, None)

    def pipeline(self):
        pipe = Mock()
        pipe.__aenter__ = AsyncMock(return_value=pipe)
        pipe.__aexit__ = AsyncMock(return_value=False)

        async def commit():
            if pipe.incr.called:
                key, = pipe.incr.call_args.args
                count = self.data[key] = self.data.get(key, 0) + 1
                self.expiry.setdefault(key, pipe.expire.call_args.args[1])
                return count, True, self.expiry[key]
            for call in pipe.delete.call_args_list:
                await self.delete(*call.args)
            key, token = pipe.set.call_args.args
            self.data[key] = token
            self.expiry[key] = pipe.set.call_args.kwargs["ex"]

        pipe.execute = AsyncMock(side_effect=commit)
        return pipe


def make_app(settings):
    app = FastAPI()
    register_exception_handlers(app)
    app.add_middleware(SessionMiddleware, settings=settings)
    app.state.redis = Store()
    app.dependency_overrides[get_mysql_session] = lambda: Mock()
    app.include_router(router)

    @app.websocket("/test-stream")
    async def stream(ws: WebSocket):
        await ws.accept()
        await ws.send_text("ready")
        await ws.receive()

    return app


class AuthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.settings = Settings(
            _env_file=None, auth_origin=ORIGIN, auth_enabled=True,
            auth_username=LOGIN["username"], auth_password_hash=hash_password(LOGIN["password"]),
            session_expire_days=30,
        )

    def setUp(self):
        self.app = make_app(self.settings)
        self.store = self.app.state.redis
        self.client = self.enterContext(TestClient(
            self.app, base_url=ORIGIN, headers={"Origin": ORIGIN}, client=("192.0.2.1", 4201),
        ))

    def login(self):
        result = self.client.post(AUTH + "/login", json=LOGIN)
        self.assertEqual(result.status_code, 200, result.text)
        self.assertNotIn("password", result.text)
        return result

    def test_private_routes_and_docs_are_locked_before_body_validation(self):
        for path in ["/docs", "/redoc", "/openapi.json", AUTH + "/me", "/api/v1/accounts",
                     "/api/v1/uploads/test", "/api/v1/watchlists", "/api/v1/market-data/contracts",
                     "/api/v1/futures/klines", "/api/v1/accounts/1/trade-records"]:
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 401)
        self.assertEqual(self.client.post("/api/v1/uploads").status_code, 401)
        self.assertEqual(self.client.post("/api/v1/market-data/sync").status_code, 401)
        self.assertNotIn(AUTH + "/register", self.app.openapi()["paths"])

    def test_cookie_rotation_network_change_csrf_and_logout(self):
        first = self.login()
        for attribute in ["HttpOnly", "Secure", "SameSite=lax", "Path=/", "Max-Age=2592000"]:
            self.assertIn(attribute, first.headers["set-cookie"])
        previous = self.client.cookies["__Host-lensfield"]
        self.assertFalse(any(previous in key for key in self.store.data))
        with TestClient(self.app, base_url=ORIGIN, client=("198.51.100.2", 4300)) as remote:
            remote.cookies.set("__Host-lensfield", previous)
            self.assertEqual(remote.get(AUTH + "/me").json(), first.json())
            second = self.login()
            self.assertEqual(remote.get(AUTH + "/me").status_code, 401)
        self.assertNotEqual(previous, self.client.cookies["__Host-lensfield"])
        self.assertEqual(self.client.get("/docs").status_code, 200)
        self.assertEqual(self.client.post(AUTH + "/logout").status_code, 403)
        self.assertEqual(self.client.post("/api/v1/uploads").status_code, 403)
        headers = {"X-CSRF-Token": second.json()["csrf_token"]}
        self.assertEqual(self.client.post("/api/v1/uploads", headers=headers).status_code, 422)
        self.assertEqual(self.client.post(AUTH + "/logout", headers=headers).status_code, 204)
        self.assertFalse(self.store.data)
        self.assertEqual(self.client.get(AUTH + "/me").status_code, 401)
        self.assertEqual(self.client.post(AUTH + "/logout").status_code, 204)

    def test_changing_password_invalidates_sessions_even_when_redis_is_preserved(self):
        self.login()
        changed = self.settings.model_copy(
            update={"auth_password_hash": SecretStr(hash_password("new-test-password"))},
        )
        restarted = make_app(changed)
        restarted.state.redis = self.store
        with TestClient(restarted, base_url=ORIGIN, headers={"Origin": ORIGIN}) as client:
            client.cookies.update(self.client.cookies)
            self.assertEqual(client.get(AUTH + "/me").status_code, 401)
            self.assertEqual(client.post(AUTH + "/login", json=LOGIN).status_code, 401)
            credentials = {**LOGIN, "password": "new-test-password"}
            self.assertEqual(client.post(AUTH + "/login", json=credentials).status_code, 200)

    def test_login_failure_and_throttling(self):
        denied = self.client.post(AUTH + "/login", headers={"Origin": "https://other.example"}, json=LOGIN)
        self.assertEqual(denied.status_code, 403)
        invalid = self.client.post(AUTH + "/login", json={**LOGIN, "password": "wrong"})
        self.assertEqual(invalid.status_code, 401)
        self.assertNotIn("set-cookie", invalid.headers)
        key = next(iter(self.store.data))
        self.store.data[key] = 10
        limited = self.client.post(AUTH + "/login", json=LOGIN)
        self.assertEqual(limited.status_code, 429)
        self.assertEqual(limited.headers["retry-after"], "900")

    def test_unavailable_store_and_expiry_fail_closed(self):
        self.login()
        with patch.object(self.store, "get", side_effect=RedisConnectionError()):
            self.assertEqual(self.client.get("/docs").status_code, 503)
        self.store.data.clear()
        self.assertEqual(self.client.get("/docs").status_code, 401)

    def test_socket_requires_origin_and_valid_session_even_while_idle(self):
        with self.assertRaises(WebSocketDisconnect):
            with self.client.websocket_connect("/api/v1/futures/stream?exchange=DCE&contract=jm2705"):
                self.fail("anonymous socket accepted")
        with self.assertRaises(WebSocketDisconnect):
            with self.client.websocket_connect("/api/v1/drawings/stream"):
                self.fail("anonymous drawing socket accepted")
        result = self.login()
        cookie = f"__Host-lensfield={self.client.cookies['__Host-lensfield']}"
        with self.assertRaises(WebSocketDisconnect):
            headers = {"Origin": "https://other.example", "Cookie": cookie}
            with self.client.websocket_connect("/test-stream", headers=headers):
                self.fail("cross-origin socket accepted")
        with patch("app.middlewares.auth.CHECK_INTERVAL", 0.02):
            headers = {"Origin": ORIGIN, "Cookie": cookie}
            with self.client.websocket_connect("/test-stream", headers=headers) as socket:
                self.assertEqual(socket.receive_text(), "ready")
                headers = {"X-CSRF-Token": result.json()["csrf_token"]}
                self.client.post(AUTH + "/logout", headers=headers)
                self.assertEqual(socket.receive()["code"], 4401)

    def test_unconfigured_credentials_and_local_only_mode(self):
        empty = self.settings.model_copy(update={"auth_username": ""})
        with TestClient(make_app(empty), base_url=ORIGIN, headers={"Origin": ORIGIN}) as client:
            self.assertEqual(client.post(AUTH + "/login", json=LOGIN).status_code, 503)
            self.assertEqual(client.get(AUTH + "/me").status_code, 401)
        with self.assertRaises(ValidationError):
            Settings(_env_file=None, auth_enabled=False, auth_origin=ORIGIN)
        local = make_app(Settings(_env_file=None, auth_enabled=False, auth_origin="", host="127.0.0.1"))
        with TestClient(local, base_url="http://localhost", client=("127.0.0.1", 1234)) as client:
            self.assertFalse(client.get(AUTH + "/me").json()["auth_enabled"])
            self.assertEqual(client.get("/docs", headers={"X-Forwarded-For": "192.0.2.3"}).status_code, 403)
        with TestClient(local, base_url="http://localhost", client=("192.0.2.2", 1234)) as client:
            self.assertEqual(client.get("/docs").status_code, 403)

    def test_setup_rejects_invalid_lengths_and_blank_passwords_without_writing(self):
        with (
            tempfile.TemporaryDirectory() as directory,
            patch("app.setup_auth.PROJECT_DIR", Path(directory)),
            patch("builtins.input", return_value="tester"),
        ):
            for password in ("a" * 7, " " * 8, "a" * 129):
                with self.subTest(password_length=len(password)), patch(
                    "app.setup_auth.getpass", return_value=password
                ):
                    with self.assertRaises(SystemExit):
                        main()
                    self.assertFalse((Path(directory) / ".env").exists())

    def test_setup_preserves_other_settings_and_only_stores_hash(self):
        password = "testpass"
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / ".env"
            file.write_text("AUTH_ENABLED=false\nPORT=9876\n", encoding="utf-8")
            with (
                patch("app.setup_auth.PROJECT_DIR", file.parent),
                patch("builtins.input", return_value="tester"),
                patch("app.setup_auth.getpass", return_value=password),
            ):
                main()
            self.assertNotIn(password, file.read_text(encoding="utf-8"))
            config = Settings(_env_file=file, auth_origin=ORIGIN)
            self.assertTrue(config.auth_enabled)
            self.assertEqual(config.port, 9876)
            self.assertTrue(_verify(password, config.auth_password_hash.get_secret_value()))
            with TestClient(make_app(config), base_url=ORIGIN, headers={"Origin": ORIGIN}) as client:
                response = client.post(AUTH + "/login", json={"username": "tester", "password": password})
                self.assertEqual(response.status_code, 200)
