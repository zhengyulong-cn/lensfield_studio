import unittest
from datetime import datetime
from unittest.mock import AsyncMock, Mock

from sqlalchemy import create_engine

from app.infrastructure.future_instrument_repository import future_instruments
from app.infrastructure.kline_repository import klines
from app.infrastructure.market_data_repository import (
    instrument_has_history,
    list_contracts,
    list_realtime_contracts,
    update_realtime_setting,
)


class MarketDataRepositoryTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        db = engine.connect()
        self.addCleanup(db.close)
        future_instruments.create(db)
        klines.create(db)
        self.session = Mock(execute=AsyncMock(side_effect=db.execute))
        db.execute(future_instruments.insert(), [
            dict(exchange="DCE", contract="a", contract_name="豆一", realtime_enabled=True, active=False),
            dict(exchange="DCE", contract="b", contract_name="豆二", realtime_enabled=True, active=True),
        ])
        db.execute(klines.insert(), [
            dict(source=source, exchange=exchange, contract=contract, date_time=datetime(2026, 1, day),
                 open=1, high=1, low=1, close=1, volume=1, hold=1)
            for source, exchange, contract, day in [
                ("tqsdk", "DCE", "a", 2), ("tqsdk", "DCE", "a", 1),
                ("other", "DCE", "a", 3), ("other", "DCE", "b", 3),
                ("tqsdk", "CZCE", "a", 1),
            ]
        ])

    async def test_stats_group_by_exchange_and_contract_before_joining_metadata(self):
        missing, historical = await list_contracts(self.session)
        self.assertEqual((missing["exchange"], missing["count"]), ("CZCE", 1))
        self.assertIsNone(missing["contract_name"])
        self.assertEqual((historical["contract_name"], historical["count"]), ("豆一", 2))
        self.assertEqual((historical["first"].day, historical["last"].day), (1, 2))

    async def test_subscriptions_require_catalogue_setting_and_tqsdk_history(self):
        self.assertIsNone(await instrument_has_history(self.session, "CZCE", "a"))
        self.assertFalse(await instrument_has_history(self.session, "DCE", "b"))
        self.assertTrue(await instrument_has_history(self.session, "DCE", "a"))
        self.assertEqual(await list_realtime_contracts(self.session), [("DCE", "a")])
        await update_realtime_setting(self.session, "DCE", "a", False)
        self.assertEqual(await list_realtime_contracts(self.session), [])
