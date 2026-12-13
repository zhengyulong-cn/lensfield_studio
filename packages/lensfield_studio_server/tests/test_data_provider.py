import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from threading import get_ident

import pandas as pd
from unittest.mock import AsyncMock, patch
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

    def query_symbol_info(self, symbols):
        return pd.DataFrame([{"instrument_id": "SHFE.cu2701", "instrument_name": "沪铜", "price_tick": 10, "volume_multiple": 5}, {"instrument_id": "DCE.jm2701", "instrument_name": "焦煤", "price_tick": 0.5, "volume_multiple": 60}])

    def close(self):
        self.thread_ids.append(get_ident())
        self.closed = True


class ProviderTests(unittest.TestCase):
    def test_active_futures_forwarding(self):
        manager = FakeManager()
        service = DataProvider({"fake": TqSdkProvider(manager)}, "fake")
        try:
            self.assertEqual(service.get_active_futures(), [{"exchange": "SHFE", "contract": "cu2701", "contractName": "沪铜", "price_tick": Decimal('10.0'), "tick_value": Decimal('50.0')}, {"exchange": "DCE", "contract": "jm2701", "contractName": "焦煤", "price_tick": Decimal('0.5'), "tick_value": Decimal('30')}])
            self.assertEqual(manager.query, {"ins_class": ["FUTURE"], "exchange_id": ["SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX"], "expired": False})
        finally:
            service.close()
        self.assertEqual(len(set(manager.thread_ids)), 1)

    def test_active_futures_route(self):
        from fastapi import FastAPI
        from app.routers.futures import router
        from app.infrastructure.dependencies import get_mysql_session
        test_app = FastAPI()
        test_app.include_router(router)
        test_app.dependency_overrides[get_mysql_session] = lambda: object()
        expected = [{"exchange": "SHFE", "contract": "cu2701", "contractName": "沪铜"}]
        with patch("app.routers.futures.list_instruments", new_callable=AsyncMock, return_value=expected):
            with TestClient(test_app) as client:
                self.assertEqual(client.get("/futures/contracts").json(), expected)

    def test_instrument_queries_are_batched(self):
        class BatchManager(FakeManager):
            def __init__(self):
                super().__init__()
                self.batches = []

            def query_quotes(self, **kwargs):
                return [f"DCE.x{index}" for index in range(101)]

            def query_symbol_info(self, symbols):
                self.batches.append(list(symbols))
                return pd.DataFrame([{"instrument_id": symbol, "instrument_name": symbol} for symbol in symbols])

        manager = BatchManager()
        provider = TqSdkProvider(manager)
        try:
            self.assertEqual(len(provider.get_active_futures()), 101)
            self.assertEqual([len(batch) for batch in manager.batches], [50, 50, 1])
        finally:
            provider.close()

    def test_missing_invalid_tick_parameters_do_not_become_fake_values(self):
        class MissingManager(FakeManager):
            def query_symbol_info(self, symbols):
                return pd.DataFrame([
                    {"instrument_id": "SHFE.cu2701", "instrument_name": "沪铜", "price_tick": 0.2, "volume_multiple": float('nan')},
                    {"instrument_id": "DCE.jm2701", "instrument_name": "焦煤", "price_tick": float('nan'), "volume_multiple": 60},
                ])
        service = DataProvider({"fake": TqSdkProvider(MissingManager())}, "fake")
        try:
            copper, coal = service.get_active_futures()
            self.assertEqual(copper["price_tick"], Decimal('0.2'))
            self.assertIsNone(copper["tick_value"])
            self.assertIsNone(coal["price_tick"])
            self.assertIsNone(coal["tick_value"])
        finally:
            service.close()

    def test_kline_conversion_and_thread_lifecycle(self):
        manager = FakeManager()
        service = DataProvider({"fake": TqSdkProvider(manager)}, "fake")
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(lambda _: service.get_kline_data("SHFE", "cu2501", 300, 1), range(2)))
            self.assertEqual(results[0][0].date_time, datetime(2026, 12, 3, 15, 0, tzinfo=BEIJING))
            self.assertEqual(results[0][0].close, Decimal("11"))
            manager.frame.loc[0, "datetime"] = pd.Timestamp("2026-12-03 14:30:00", tz=BEIJING).value
            self.assertEqual(service.get_kline_data("SHFE", "cu2501", 1800, 1)[0].date_time.hour, 15)
            self.assertEqual(service.get_kline_data("SHFE", "cu2501", 1800, 1)[0].date_time.minute, 0)
        finally:
            service.close()
        self.assertTrue(manager.closed)
        self.assertEqual(len(set(manager.thread_ids)), 1)
        with self.assertRaises(RuntimeError):
            service.get_kline_data("SHFE", "cu2501", 300, 1)

    def test_application_lifespan(self):
        with patch("app.services.realtime.RealtimeService.start", new_callable=AsyncMock), patch("app.services.realtime.RealtimeService.close", new_callable=AsyncMock):
            with TestClient(app) as client:
                self.assertEqual(client.get("/health").status_code, 200)


if __name__ == "__main__":
    unittest.main()
