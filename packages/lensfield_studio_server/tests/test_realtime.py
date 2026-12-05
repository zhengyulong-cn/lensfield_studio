import unittest
import json
from types import SimpleNamespace
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

from app.services.realtime import RealtimeService


class RedisStub:
    def __init__(self):
        self.values = {}

    async def set(self, key, value):
        self.values[key] = value


class RealtimeTests(unittest.IsolatedAsyncioTestCase):
    async def test_quote_snapshot_is_saved_and_broadcast(self):
        service = RealtimeService(None, RedisStub())
        queue = __import__('asyncio').Queue()
        service.listeners['DCE.jm2701'] = {queue}
        quote = SimpleNamespace(last_price=105.0, pre_close=100.0, datetime='2026-12-04 15:00:00.000000')
        snapshot = service._quote_snapshot('DCE.jm2701', quote)
        await service._process(snapshot)
        self.assertEqual((await queue.get())['pre_close'], 100.0)
        saved = json.loads(service.redis.values['market:tqsdk:quote:last:DCE.jm2701'])
        self.assertEqual(saved['time'], '2026-12-04T15:00:00+08:00')

    async def test_multiple_symbols_and_gap_do_not_mix_bars(self):
        redis = RedisStub()
        service = RealtimeService(None, redis)
        service._persist = AsyncMock()
        service._has_anchor = AsyncMock(return_value=True)
        start = datetime(2026, 1, 1, 13, 0, tzinfo=timezone.utc)

        async def tick(symbol, minutes, price, volume):
            timestamp = start + timedelta(minutes=minutes)
            await service._process({"type": "tick", "symbol": symbol, "id": minutes, "datetime": int(timestamp.timestamp() * 1_000_000_000), "last_price": price, "volume": volume, "open_interest": 42, "sessions": [["21:00:00", "23:00:00"]]})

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

    async def test_auction_does_not_create_opening_time_bar(self):
        service = RealtimeService(None, RedisStub())
        service._persist = AsyncMock()
        zone = timezone(timedelta(hours=8))
        async def tick(hour, minute):
            timestamp = datetime(2026, 12, 4, hour, minute, tzinfo=zone)
            await service._process({"type": "tick", "symbol": "DCE.jm2701", "id": minute, "datetime": int(timestamp.timestamp() * 1_000_000_000), "last_price": 100, "volume": 1, "open_interest": 2, "sessions": [["21:00:00", "23:00:00"]]})
        await tick(20, 59)
        self.assertNotIn("DCE.jm2701", service.bars)
        await tick(21, 0)
        await tick(21, 5)
        service._persist.assert_awaited_once()
        self.assertEqual(service._bar_data(service._persist.await_args.args[1])["date_time"], "2026-12-04T21:05:00+08:00")

    async def test_tick_snapshot_preserves_previous_close(self):
        redis = RedisStub()
        service = RealtimeService(None, redis)
        timestamp = datetime(2026, 12, 4, 21, 1, tzinfo=timezone(timedelta(hours=8)))
        await service._process({"type": "tick", "symbol": "DCE.jm2701", "id": 1, "datetime": int(timestamp.timestamp() * 1_000_000_000), "last_price": 105, "pre_close": 100, "volume": 1, "open_interest": 2, "sessions": [["21:00:00", "23:00:00"]]})
        saved = json.loads(redis.values["market:tqsdk:tick:last:DCE.jm2701"])
        self.assertEqual(saved["pre_close"], 100)


if __name__ == "__main__":
    unittest.main()
