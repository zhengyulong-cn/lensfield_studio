import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.infrastructure.dependencies import get_mysql_session
from app.routers.futures import router
from app.routers.futures import _is_current_realtime_bar, _live_period_data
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
    def test_only_current_five_minute_bar_is_live(self):
        zone = timezone(timedelta(hours=8))
        now = datetime(2026, 12, 3, 16, 47, tzinfo=zone)
        self.assertFalse(_is_current_realtime_bar({"start": now.replace(hour=14, minute=55)}, now))
        self.assertTrue(_is_current_realtime_bar({"start": now.replace(minute=45)}, now))

    def test_live_period_identifies_current_bucket(self):
        import asyncio
        from contextlib import asynccontextmanager
        from types import SimpleNamespace

        @asynccontextmanager
        async def session_factory():
            yield object()

        zone = timezone(timedelta(hours=8))
        start = datetime(2026, 12, 3, 21, 5, tzinfo=zone)
        def make_bar(index):
            return KlineData(start + timedelta(minutes=index * 5), *[Decimal(index + 10)] * 4, Decimal("1"), Decimal("2"))

        websocket = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(mysql_session_factory=session_factory)))
        async def check(interval, count):
            historical = [make_bar(index) for index in range(count)]
            current = make_bar(count)
            payload = {"date_time": current.date_time.isoformat(), "open": current.open, "high": current.high,
                       "low": current.low, "close": current.close, "volume": current.volume, "hold": current.hold}
            with patch("app.routers.futures.get_aggregation_klines", new_callable=AsyncMock, return_value=historical):
                return await _live_period_data(websocket, "DCE.jm2701", interval, payload)

        for interval, count in ((900, 3), (1800, 6), (3600, 12), (10800, 36)):
            with self.subTest(interval=interval):
                partial = asyncio.run(check(interval, 2))
                self.assertEqual(partial["bucket_start"], start.isoformat())
                self.assertEqual(partial["date_time"], (start + timedelta(minutes=10)).isoformat())
                next_bucket = asyncio.run(check(interval, count))
                self.assertEqual(next_bucket["bucket_start"], (start + timedelta(minutes=5 * count)).isoformat())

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
        with patch("app.routers.futures.get_aggregation_klines", new_callable=AsyncMock, return_value=historical), patch("app.routers.futures._is_current_realtime_bar", return_value=True):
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
