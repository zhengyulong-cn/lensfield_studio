import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from threading import get_ident

import pandas as pd
from fastapi.testclient import TestClient

from app.services.data_provider import DataProvider
from app.services.data_provider.tqsdk_provider import TqSdkProvider
from main import app

BEIJING = timezone(timedelta(hours=8))


class FakeManager:
    def __init__(self):
        self.thread_ids = []
        self.closed = False
        self.frame = pd.DataFrame([{
            "datetime": pd.Timestamp("2026-12-03 14:55:00", tz=BEIJING).value,
            "open": 10, "high": 12, "low": 9, "close": 11,
            "volume": 20, "close_oi": 30,
        }])

    @contextmanager
    def session(self):
        self.thread_ids.append(get_ident())
        yield self

    def get_kline_serial(self, symbol, interval_seconds, data_length):
        return self.frame

    def wait_update(self, deadline):
        return True

    def query_quotes(self, **kwargs):
        self.query = kwargs
        return ["SHFE.cu2701", "DCE.jm2701"]

    def close(self):
        self.thread_ids.append(get_ident())
        self.closed = True


class ProviderTests(unittest.TestCase):
    def test_active_futures_forwarding(self):
        manager = FakeManager()
        service = DataProvider({"fake": TqSdkProvider(manager)}, "fake")
        try:
            self.assertEqual(service.get_active_futures(), ["SHFE.cu2701", "DCE.jm2701"])
            self.assertEqual(manager.query, {"ins_class": ["FUTURE"], "exchange_id": ["SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX"], "expired": False})
        finally:
            service.close()
        self.assertEqual(len(set(manager.thread_ids)), 1)

    def test_active_futures_route(self):
        with TestClient(app) as client:
            original = client.app.state.data_provider
            class FakeProvider:
                def get_active_futures(self):
                    return ["SHFE.cu2701"]
            client.app.state.data_provider = FakeProvider()
            try:
                self.assertEqual(client.get("/api/v1/futures/contracts").json(), ["SHFE.cu2701"])
            finally:
                client.app.state.data_provider = original

    def test_kline_conversion_and_thread_lifecycle(self):
        manager = FakeManager()
        service = DataProvider({"fake": TqSdkProvider(manager)}, "fake")
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(lambda _: service.get_kline_data("SHFE.cu2501", 300, 1), range(2)))
            self.assertEqual(results[0][0].date_time, datetime(2026, 12, 3, 15, 0, tzinfo=BEIJING))
            self.assertEqual(results[0][0].close, Decimal("11"))
            manager.frame.loc[0, "datetime"] = pd.Timestamp("2026-12-03 14:30:00", tz=BEIJING).value
            self.assertEqual(service.get_kline_data("SHFE.cu2501", 1800, 1)[0].date_time.hour, 15)
            self.assertEqual(service.get_kline_data("SHFE.cu2501", 1800, 1)[0].date_time.minute, 0)
        finally:
            service.close()
        self.assertTrue(manager.closed)
        self.assertEqual(len(set(manager.thread_ids)), 1)
        with self.assertRaises(RuntimeError):
            service.get_kline_data("SHFE.cu2501", 300, 1)

    def test_application_lifespan(self):
        with TestClient(app) as client:
            self.assertEqual(client.get("/health").status_code, 200)


if __name__ == "__main__":
    unittest.main()
