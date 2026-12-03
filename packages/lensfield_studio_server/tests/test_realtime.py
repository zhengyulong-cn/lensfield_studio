import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

from app.services.realtime import RealtimeService


class RedisStub:
    def __init__(self):
        self.values = {}

    async def set(self, key, value):
        self.values[key] = value


class RealtimeTests(unittest.IsolatedAsyncioTestCase):
    async def test_multiple_symbols_and_gap_do_not_mix_bars(self):
        redis = RedisStub()
        service = RealtimeService(None, redis)
        service._persist = AsyncMock()
        service._has_anchor = AsyncMock(return_value=True)
        start = datetime(2026, 1, 1, 13, 0, tzinfo=timezone.utc)

        async def tick(symbol, minutes, price, volume):
            timestamp = start + timedelta(minutes=minutes)
            await service._process({"type": "tick", "symbol": symbol, "id": minutes, "datetime": int(timestamp.timestamp() * 1_000_000_000), "last_price": price, "volume": volume, "open_interest": 42})

        await tick("DCE.a", 0, 10, 100)
        await tick("DCE.b", 0, 20, 200)
        await tick("DCE.a", 5, 11, 105)
        await tick("DCE.b", 5, 21, 210)
        await tick("DCE.a", 6, 12, 107)
        await service._process({"type": "status", "symbol": "DCE.b", "status": "gap"})
        await tick("DCE.a", 10, 13, 110)
        self.assertEqual(service._persist.await_count, 3)
        symbol, bar = service._persist.await_args_list[-1].args
        self.assertEqual(symbol, "DCE.a")
        self.assertEqual((bar["open"], bar["high"], bar["close"], bar["volume"]), (11, 12, 12, 7))
        self.assertNotIn("DCE.b", service.bars)
        self.assertIn("market:tqsdk:tick:last:DCE.a", redis.values)
        self.assertIn("market:tqsdk:tick:last:DCE.b", redis.values)


if __name__ == "__main__":
    unittest.main()
