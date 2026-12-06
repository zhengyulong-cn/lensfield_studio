import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.infrastructure.dependencies import get_mysql_session
from app.routers.futures import router
from app.services.data_provider.data_models import KlineData


class FakeRedis:
    async def get(self, key):
        return None


class FakeRealtime:
    def __init__(self):
        self.listeners = {}
        self.redis = FakeRedis()
        self.symbols = {"DCE.jm2701"}
        self.thread = type("Thread", (), {"is_alive": lambda self: True})()
        self.bars = {"DCE.jm2701": {"start": datetime(2026, 12, 3, 21, 5, tzinfo=timezone(timedelta(hours=8))), "open": 10, "high": 12, "low": 9, "close": 11, "volume": 3, "hold": 5}}

    def _bar_data(self, bar):
        return {"date_time": (bar["start"] + timedelta(minutes=5)).isoformat(), **{key: bar[key] for key in ("open", "high", "low", "close", "volume", "hold")}}


class FuturesRouteTests(unittest.TestCase):
    def test_websocket_snapshot_serializes_all_periods(self):
        from contextlib import asynccontextmanager

        @asynccontextmanager
        async def session_factory():
            yield object()

        app = FastAPI()
        app.include_router(router)
        app.state.realtime = FakeRealtime()
        app.state.mysql_session_factory = session_factory
        start = datetime(2026, 12, 3, 21, 5, tzinfo=timezone(timedelta(hours=8)))
        historical = [KlineData(start, *[Decimal("9.5")] * 6)]
        with patch("app.routers.futures.get_aggregation_klines", new_callable=AsyncMock, return_value=historical):
            with TestClient(app) as client:
                for interval in (300, 900, 1800, 3600, 10800):
                    with self.subTest(interval=interval):
                        with client.websocket_connect(f"/futures/stream?exchange=DCE&contract=jm2701&interval_seconds={interval}") as socket:
                            self.assertEqual(socket.receive_json()["type"], "status")
                            candle = socket.receive_json()
                            self.assertEqual(candle["type"], "kline")
                            self.assertEqual((candle["exchange"], candle["contract"]), ("DCE", "jm2701"))
                            self.assertNotIn("symbol", candle)
                            self.assertEqual(float(candle["data"]["close"]), 11)

    def test_five_minute_query_uses_database_repository(self):
        app = FastAPI()
        app.include_router(router)
        session = object()
        app.dependency_overrides[get_mysql_session] = lambda: session
        with patch("app.routers.futures.get_stored_klines", new_callable=AsyncMock, return_value=[]) as fetch:
            with TestClient(app) as client:
                response = client.get("/futures/klines", params={"exchange": "DCE", "contract": "jm2701", "interval_seconds": 300, "data_length": 200})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(), [])
                fetch.assert_awaited_once_with(session, "DCE", "jm2701", 200)
                self.assertEqual(client.get("/futures/klines", params={"exchange": "DCE", "contract": "jm2701", "interval_seconds": 600}).status_code, 400)


if __name__ == "__main__":
    unittest.main()
