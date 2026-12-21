import unittest
from datetime import datetime, timedelta
from decimal import Decimal
from unittest.mock import AsyncMock, Mock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import BEIJING, klines
from app.routers.futures import router
from app.services.data_provider.data_models import KlineData
from app.services.trade_review import review_window


class ReviewTests(unittest.TestCase):
    def test_end_stamps_and_session_gaps(self):
        start = datetime(2026, 1, 2, 9, tzinfo=BEIJING)
        rows = [KlineData(start + timedelta(minutes=i), *([Decimal(1)] * 6))
                for i in [5, 10, 15, 35, 40, 45]]
        same = review_window(rows, 6, start, rows[-1].date_time)
        self.assertEqual(same.open_bar, rows[-1].date_time)
        self.assertEqual(same.close_bar, same.open_bar)
        gap = review_window(rows, 6, start + timedelta(minutes=20), None)
        self.assertIsNone(gap.open_bar)
        self.assertIsNone(gap.close_bar)
        exact = review_window(rows, 1, rows[0].date_time, rows[0].date_time + timedelta(seconds=1))
        self.assertEqual(exact.open_bar, rows[0].date_time)
        self.assertEqual(exact.close_bar, rows[1].date_time)
        self.assertIsNone(review_window([], 1, start, None).open_bar)

    def test_historical_window_and_period_mapping(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        db = self.enterContext(engine.connect())
        klines.create(db)
        session = Mock(scalar=AsyncMock(side_effect=db.scalar), execute=AsyncMock(side_effect=db.execute))
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_mysql_session] = lambda: session
        client = self.enterContext(TestClient(app))
        start = datetime(2026, 1, 1, 9, 5)
        db.execute(klines.insert(), [
            dict(source="tqsdk", exchange="DCE", contract="jm2705",
                 date_time=start + timedelta(days=day, minutes=5*i),
                 open=10, close=11, high=12, low=9, volume=1, hold=1)
            for day in range(100) for i in range(60)
        ])
        params = dict(exchange="DCE", contract="jm2705", interval_seconds=300,
                      open_time="2026-02-11T09:07:00", close_time="2026-02-16T01:32:00Z")
        def fetch(interval):
            response = client.get("/futures/klines/review", params={**params,"interval_seconds":interval})
            self.assertEqual(response.status_code, 200, response.text[:300])
            return response.json()
        five = fetch(300)
        self.assertEqual(five["open_bar"], "2026-02-11T09:10:00+08:00")
        self.assertEqual(five["close_bar"], "2026-02-16T09:35:00+08:00")
        self.assertLess(len(five["candles"]), 1000)
        self.assertGreater(len(five["candles"]), 300)
        thirty = fetch(1800)
        self.assertEqual(thirty["open_bar"], "2026-02-11T09:30:00+08:00")
        self.assertEqual(thirty["close_bar"], "2026-02-16T10:00:00+08:00")
        self.assertIn("2026-02-11T09:10:00+08:00", thirty["base_times"])
        self.assertEqual(thirty["candles"][0]["date_time"][11:16], "09:30")
        expanded = client.get("/futures/klines/review", params={
            **params, "range_start": "2026-01-05T09:05:00", "range_end": "2026-03-15T10:00:00",
        })
        self.assertEqual(expanded.status_code, 200)
        self.assertIn("2026-01-05T09:05:00+08:00", expanded.json()["base_times"])
        self.assertIn("2026-03-15T10:00:00+08:00", expanded.json()["base_times"])
        self.assertEqual(expanded.json()["open_bar"], five["open_bar"])
        self.assertEqual(expanded.json()["close_bar"], five["close_bar"])
        self.assertEqual(client.get("/futures/klines/review", params={**params,"close_time":"2026-01-01T10:00"}).status_code,422)
