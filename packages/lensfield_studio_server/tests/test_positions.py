import unittest
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.future_instrument_repository import future_instruments
from app.infrastructure.mysql import create_tables
from app.infrastructure.watchlist_repository import watchlists
from app.routers import positions


class PositionTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        db = self.enterContext(engine.connect())
        db.exec_driver_sql("PRAGMA foreign_keys=ON")
        create_tables(db)
        symbol = {"exchange": "DCE", "contract": "jm2705"}
        db.execute(watchlists.insert().values(name="自选", contracts=[symbol]))
        db.execute(future_instruments.insert().values(
            **symbol, contract_name="焦煤", price_tick=0.5, tick_value=30,
        ))
        db.commit()
        session = Mock(execute=AsyncMock(side_effect=db.execute), commit=AsyncMock(side_effect=db.commit))
        app = FastAPI()
        app.include_router(positions.router)
        app.dependency_overrides[get_mysql_session] = lambda: session
        self.client = self.enterContext(TestClient(app))
        self.start = datetime(2026, 12, 14, 10)
        self.clock = self.enterContext(patch.object(positions, "now", return_value=self.start))
        self.body = dict(**symbol, direction="short", lots=2, open_time="2026-12-14T01:30:00Z",
                         cost=1205, stop_price=1214.5, days=3, enabled=True, frequency="once",
                         conditions=["stop", "candle", "structure"], popup=True, sound=False)
        self.signal = dict(revision=1, kind="stop", price=1214.5, bar_time=1800000000, reason="触及止损")

    def current(self):
        return self.client.get("/positions").json()[0]

    def trigger(self, **kwargs):
        return self.client.post("/positions/1/alerts", json={**self.signal, **kwargs}).json()

    def create(self, **kwargs):
        result = self.client.post("/positions", json={**self.body, **kwargs})
        self.assertEqual(result.status_code, 201, result.text)

    def test_input_and_contract_metadata(self):
        for invalid in [{"contract": "other"}, {"exchange": "other"}, {"lots": 1.2}, {"lots": 0},
                        {"cost": 12.345}, {"stop_price": "15"}, {"days": 5}, {"conditions": []},
                        {"conditions": ["stop", "stop"]}, {"popup": False},
                        {"open_time": "2026-12-15T10:00:00"}]:
            with self.subTest(invalid=invalid):
                response = self.client.post("/positions", json={**self.body, **invalid})
                self.assertEqual(response.status_code, 422, response.text)
        self.create()
        p = self.current()
        self.assertEqual(p["price_tick"], 0.5)
        self.assertEqual(p["tick_value"], 30)
        self.assertEqual(p["stop_price"], 1214.5)
        self.assertEqual(p["open_time"], "2026-12-14T09:30:00")
        self.assertEqual(p["expires_at"], "2026-12-17T10:00:00")

    def test_once_stops_all_rules_and_history_survives_close(self):
        self.create()
        self.assertEqual(self.trigger(), {"accepted": True, "refresh": True})
        self.assertFalse(self.current()["enabled"])
        self.assertFalse(self.trigger(kind="structure")["accepted"])
        self.assertEqual(self.client.post("/positions/1/close").status_code, 204)
        self.assertIsNotNone(self.current()["closed_at"])
        self.assertEqual(self.client.post("/positions/1/monitor", json={"enabled": True}).status_code, 409)
        self.assertEqual(self.client.post("/positions/1/alerts", json=self.signal).status_code, 409)
        records = self.client.get("/positions/alerts").json()
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["price"], 1214.5)

    def test_repeat_by_condition_and_bar_and_pagination(self):
        self.create(frequency="repeat")
        self.assertTrue(self.trigger()["accepted"])
        self.assertFalse(self.trigger(price=1215)["accepted"])
        self.assertTrue(self.trigger(kind="candle")["accepted"])
        self.assertTrue(self.trigger(bar_time=1800000300)["accepted"])
        self.assertTrue(self.current()["enabled"])
        self.assertEqual(self.client.get("/positions/alerts?limit=1").json()[0]["id"], 3)
        earlier = self.client.get("/positions/alerts?before=3").json()
        self.assertEqual([row["id"] for row in earlier], [2, 1])

    def test_expiry_reactivation_and_stale_configuration(self):
        self.create()
        self.clock.return_value += timedelta(days=3)
        self.assertFalse(self.trigger()["accepted"])
        self.assertEqual(self.client.post("/positions/1/monitor", json={"enabled": True}).status_code, 204)
        self.assertEqual(self.current()["expires_at"], "2026-12-20T10:00:00")
        self.assertFalse(self.trigger()["accepted"])
        edited = {**self.body, "conditions": ["candle"], "sound": True, "popup": False}
        self.assertEqual(self.client.put("/positions/1", json=edited).status_code, 204)
        self.assertFalse(self.trigger(revision=2, kind="candle")["accepted"])
        self.assertFalse(self.trigger(revision=3)["accepted"])
        self.assertTrue(self.trigger(revision=3, kind="candle")["accepted"])
