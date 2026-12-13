import unittest
from io import BytesIO
from unittest.mock import AsyncMock, Mock, patch

from cryptography.fernet import Fernet
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine, func, inspect, select

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.mysql import create_tables
from app.infrastructure.trade_repository import trade_accounts
from app.infrastructure.uploads import uploads
from app.middlewares.exceptions import register_exception_handlers
from app.routers import accounts as account_routes, trade_records as record_routes, uploads as upload_routes


def image():
    stream = BytesIO()
    Image.new("RGB", (8, 8)).save(stream, "PNG")
    return ("files", ("截图.png", stream.getvalue(), "image/png"))


class JournalTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        self.db = engine.connect()
        self.addCleanup(self.db.close)
        self.db.exec_driver_sql("PRAGMA foreign_keys=ON")
        create_tables(self.db)
        self.db.commit()
        self.cipher = Fernet(Fernet.generate_key())
        self.enterContext(patch("app.services.account_password.account_cipher", return_value=self.cipher))
        app = FastAPI()
        register_exception_handlers(app)
        for routes in (account_routes, record_routes, upload_routes):
            app.include_router(routes.router)
        session = Mock()
        session.execute = AsyncMock(side_effect=self.db.execute)
        session.commit = AsyncMock(side_effect=self.db.commit)
        session.rollback = AsyncMock(side_effect=self.db.rollback)
        app.dependency_overrides[get_mysql_session] = lambda: session
        self.client = self.enterContext(TestClient(app))
        self.account = {"name": "主账户", "account": "0001", "password": "secret-for-test"}
        self.trade = {
            "contract": "jm2705", "lots": 2, "direction": "long", "open_price": 1250.12,
            "open_time": "2026-01-02T01:05:03Z", "fee": 1.25, "open_reason": "开仓依据",
        }
        self.path = "/accounts/1/trade-records"

    def test_records_reference_trading_accounts(self):
        self.client.post("/accounts", json=self.account)
        create_tables(self.db)
        schema = inspect(self.db)
        self.assertNotIn("accounts", schema.get_table_names())
        self.assertEqual(self.db.scalar(select(trade_accounts.c.account)), "0001")
        foreign_key, = schema.get_foreign_keys("trade_records")
        self.assertEqual(foreign_key["constrained_columns"], ["account_id"])
        self.assertEqual(foreign_key["referred_table"], "trade_accounts")
        self.assertEqual(foreign_key["referred_columns"], ["id"])

    def test_account_encryption_and_password_update(self):
        result = self.client.post("/accounts", json=self.account)
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.json(), {"id": 1, "name": "主账户", "account": "0001"})
        self.assertNotIn("password", self.client.get("/accounts").text)
        self.assertNotIn("password", self.client.get("/accounts/1").text)
        password = select(trade_accounts.c.password_encrypted)
        token = self.db.scalar(password)
        self.assertEqual(self.cipher.decrypt(token), b"secret-for-test")
        self.assertEqual(self.client.post("/accounts", json=self.account).status_code, 409)
        update = {"name": "新名称", "account": "0002"}
        self.assertEqual(self.client.put("/accounts/1", json=update).json()["name"], "新名称")
        self.assertEqual(self.db.scalar(password), token)
        self.client.put("/accounts/1", json={**update, "password": "new-test"})
        self.assertEqual(self.cipher.decrypt(self.db.scalar(password)), b"new-test")
        self.assertEqual(self.client.delete("/accounts/1").status_code, 204)
        self.assertEqual(self.client.get("/accounts").json(), [])

    def test_trade_isolation_and_image_lifetime(self):
        self.client.post("/accounts", json=self.account)
        self.client.post("/accounts", json={**self.account, "account": "0002"})
        response = self.client.post("/uploads", files=[image(), image()])
        self.assertEqual(response.status_code, 201)
        ids = [item["id"] for item in response.json()]
        self.assertEqual(len(set(ids)), 2)
        payload = {**self.trade, "screenshot_ids": ids}
        result = self.client.post(self.path, json=payload)
        self.assertEqual(result.status_code, 201, result.text)
        row = self.client.get(self.path).json()[0]
        self.assertEqual(row["screenshot_ids"], ids)
        self.assertEqual(row["open_time"], "2026-01-02T09:05:03")
        self.assertEqual(row["open_price"], 1250.12)
        self.assertEqual(row["fee"], 1.25)
        self.assertIs(type(row["lots"]), int)
        self.assertIsNone(row["close_price"])
        self.assertEqual(self.client.delete("/accounts/1").status_code, 409)
        other = "/accounts/2/trade-records"
        self.assertEqual(self.client.get(other).json(), [])
        self.assertEqual(self.client.get(other + "/1").status_code, 404)
        self.assertEqual(self.client.put(other + "/1", json=self.trade).status_code, 404)
        self.assertEqual(self.client.delete(other + "/1").status_code, 404)
        self.assertEqual(self.client.post(other, json=payload).status_code, 422)
        edit = {**payload, "close_time": "2026-01-02T13:00:01", "close_price": 1240,
                "profit": -20.25, "close_reason": "平仓", "reflection": "复盘", "screenshot_ids": ids[1:]}
        response = self.client.put(self.path + "/1", json=edit)
        self.assertEqual(response.status_code, 200, response.text)
        detail = self.client.get(self.path + "/1").json()
        self.assertEqual(detail["reflection"], "复盘")
        self.assertEqual(detail["close_price"], 1240)
        self.assertEqual(detail["profit"], -20.25)
        self.assertEqual(self.client.get("/uploads/" + ids[0]).status_code, 404)
        self.assertEqual(self.client.get("/uploads/" + ids[1]).content, image()[1][1])
        self.assertEqual(self.client.delete(self.path + "/1").status_code, 204)
        self.assertEqual(self.client.get("/uploads/" + ids[1]).status_code, 404)
        self.assertEqual(self.client.delete("/accounts/1").status_code, 204)

    def test_bad_input_is_rejected_before_writes(self):
        bad = ("files", ("fake.jpg", b"not an image", "image/jpeg"))
        self.assertEqual(self.client.post("/uploads", files=[image(), bad]).status_code, 422)
        self.assertEqual(self.db.scalar(select(func.count()).select_from(uploads)), 0)
        self.client.post("/accounts", json=self.account)
        for patch_data in [
            {"lots": 0}, {"lots": 1.5}, {"lots": "2"}, {"direction": "invalid"},
            {"fee": -1}, {"open_price": 0}, {"open_price": "1250.12"}, {"profit": True},
            {"open_price": 1.001}, {"fee": 0.001}, {"profit": -1.001},
            {"close_time": "2026-01-02T13:00", "close_price": 1.001},
            {"close_price": 1200}, {"close_time": "2025-01-01T00:00", "close_price": 1},
            {"screenshot_ids": ["0" * 32]}, {"screenshot_ids": ["0" * 32] * 2},
        ]:
            with self.subTest(patch_data=patch_data):
                result = self.client.post(self.path, json={**self.trade, **patch_data})
                self.assertEqual(result.status_code, 422, result.text)
        self.assertEqual(self.client.get(self.path).json(), [])
