"""Single-process TqSdk tick collector and bounded websocket fan-out."""

import asyncio
import json
import logging
import math
import threading
import time
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select

from app.infrastructure.future_instrument_repository import future_instruments
from app.infrastructure.kline_repository import BEIJING, klines, save_klines, split_symbol
from app.services.data_provider.data_models import KlineData
from app.services.data_provider.tqsdk_provider.tqsdk_client import TqSdkClientManager

logger = logging.getLogger(__name__)


def in_trading_session(timestamp, sessions):
    seconds = timestamp.hour * 3600 + timestamp.minute * 60 + timestamp.second
    for start, end in sessions:
        try:
            def to_seconds(value):
                hour, minute, second = (int(part) for part in value.split(":"))
                return hour * 3600 + minute * 60 + second

            first, last = to_seconds(start), to_seconds(end)
            if last < first:
                last += 86400
            if first <= seconds < last or first <= seconds + 86400 < last:
                return True
        except (ValueError, AttributeError, TypeError):
            continue
    return False


class RealtimeService:
    def __init__(self, session_factory, redis):
        self.session_factory, self.redis = session_factory, redis
        self.loop = asyncio.get_running_loop()
        self.queue = asyncio.Queue(maxsize=10000)
        self.listeners = {}
        self.stop_event = threading.Event()
        self.symbols = set()
        self.generation = {}
        self.disabled_symbols = set()
        self.symbol_locks = {}
        self.bars = {}
        self.last_ticks = {}
        self.thread = None
        self.tasks = []

    async def start(self):
        await self.refresh_symbols()
        self._ensure_collector()
        self.tasks = [asyncio.create_task(self._consume()), asyncio.create_task(self._refresh())]

    async def close(self):
        self.stop_event.set()
        if self.thread:
            await asyncio.to_thread(self.thread.join)
        for task in self.tasks:
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)

    async def refresh_symbols(self):
        previous_symbols = self.symbols
        async with self.session_factory() as session:
            query = (
                select(klines.c.exchange, klines.c.contract)
                .join(
                    future_instruments,
                    (klines.c.exchange == future_instruments.c.exchange)
                    & (klines.c.contract == future_instruments.c.contract),
                )
                .where(
                    klines.c.source == "tqsdk",
                    future_instruments.c.realtime_enabled.is_(True),
                )
                .distinct()
            )
            rows = (await session.execute(query)).all()
        self.symbols = {f"{exchange}.{contract}" for exchange, contract in rows}
        for symbol in previous_symbols - self.symbols:
            self.bars.pop(symbol, None)
            self.last_ticks.pop(symbol, None)
            self.generation[symbol] = self.generation.get(symbol, 0) + 1

    async def set_realtime_enabled(self, symbol: str, enabled: bool):
        if enabled:
            self.disabled_symbols.discard(symbol)
            self.bars.pop(symbol, None)
            self.last_ticks.pop(symbol, None)
            self.generation[symbol] = self.generation.get(symbol, 0) + 1
            await self.refresh_symbols()
            self._ensure_collector()
            return
        self.disable_symbol(symbol)
        await self.refresh_symbols()

    async def synchronized(self, symbol):
        self.disabled_symbols.discard(symbol)
        self.generation[symbol] = self.generation.get(symbol, 0) + 1
        await self.refresh_symbols()
        self._ensure_collector()

    def disable_symbol(self, symbol):
        self.disabled_symbols.add(symbol)
        self.symbols.discard(symbol)
        self.bars.pop(symbol, None)
        self.last_ticks.pop(symbol, None)
        self.generation[symbol] = self.generation.get(symbol, 0) + 1

    def _ensure_collector(self):
        if self.symbols and not self.stop_event.is_set() and (self.thread is None or not self.thread.is_alive()):
            self.thread = threading.Thread(target=self._collect, name="tqsdk-ticks", daemon=True)
            self.thread.start()

    def _emit(self, event):
        def enqueue():
            try:
                self.queue.put_nowait(event)
            except asyncio.QueueFull:
                logger.error("Tick queue overflow; stopping collector")
                self.stop_event.set()
                while not self.queue.empty():
                    self.queue.get_nowait()
                self.queue.put_nowait({"type": "status", "status": "disconnected"})
        self.loop.call_soon_threadsafe(enqueue)

    @staticmethod
    def _quote_snapshot(symbol, quote):
        price = quote.last_price
        if not isinstance(price, (int, float)) or not math.isfinite(price) or price <= 0 or not quote.datetime:
            return None
        pre_close = quote.pre_close
        if not isinstance(pre_close, (int, float)) or not math.isfinite(pre_close) or pre_close <= 0:
            pre_close = None
        try:
            timestamp = datetime.fromisoformat(quote.datetime)
        except (TypeError, ValueError):
            return None
        if timestamp.tzinfo is None:
            timestamp = timestamp.replace(tzinfo=BEIJING)
        return {"type": "quote", "symbol": symbol, "last_price": price, "pre_close": pre_close, "time": timestamp.isoformat()}

    def _collect(self):
        manager = TqSdkClientManager()
        try:
            with manager.session() as api:
                serials = {}
                last_ids = {}
                quotes = {}
                while not self.stop_event.is_set():
                    for symbol in list(self.symbols - serials.keys()):
                        try:
                            quotes[symbol] = api.get_quote(symbol)
                            serial = api.get_tick_serial(symbol, data_length=1000)
                            serials[symbol] = serial
                            last_ids[symbol] = int(serial.iloc[-1]["id"])
                            self._emit({"type": "status", "symbol": symbol, "status": "waiting_boundary"})
                            snapshot = self._quote_snapshot(symbol, quotes[symbol])
                            if snapshot:
                                self._emit(snapshot)
                        except Exception:
                            logger.exception("Tick subscription failed for %s", symbol)
                    api.wait_update(deadline=time.time() + 1)
                    for stale_symbol in set(serials) - self.symbols:
                        serials.pop(stale_symbol, None)
                        last_ids.pop(stale_symbol, None)
                        quotes.pop(stale_symbol, None)
                    for symbol, serial in serials.items():
                        if symbol not in self.symbols:
                            continue
                        if api.is_changing(quotes[symbol], ["last_price", "pre_close", "datetime"]):
                            snapshot = self._quote_snapshot(symbol, quotes[symbol])
                            if snapshot:
                                self._emit(snapshot)
                        rows = serial[serial["id"] > last_ids[symbol]]
                        for _, row in rows.iterrows():
                            tick_id = int(row["id"])
                            if tick_id != last_ids[symbol] + 1:
                                self._emit({"type": "status", "symbol": symbol, "status": "gap"})
                            last_ids[symbol] = tick_id
                            price = float(row["last_price"])
                            if not math.isfinite(price) or price <= 0:
                                continue
                            trading_time = quotes[symbol].trading_time
                            sessions = list(trading_time.day) + list(trading_time.night)
                            pre_close = quotes[symbol].pre_close
                            if not isinstance(pre_close, (int, float)) or not math.isfinite(pre_close) or pre_close <= 0:
                                pre_close = None
                            self._emit({"type": "tick", "symbol": symbol, "id": tick_id, "datetime": int(row["datetime"]), "last_price": price, "pre_close": pre_close, "volume": float(row["volume"]), "open_interest": float(row["open_interest"]), "sessions": sessions})
        except Exception:
            logger.exception("Tick collector stopped")
        finally:
            try:
                manager.close()
            finally:
                self._emit({"type": "status", "status": "disconnected"})

    async def _refresh(self):
        while True:
            await asyncio.sleep(30)
            try:
                await self.refresh_symbols()
            except Exception:
                logger.exception("Failed to refresh realtime symbols")

    async def _consume(self):
        while True:
            event = await self.queue.get()
            try:
                await self._process(event)
            except Exception:
                logger.exception("Realtime event processing failed")
                self.bars.pop(event.get("symbol"), None)
                await self._broadcast({"type": "status", "symbol": event.get("symbol"), "status": "gap"})

    async def _broadcast(self, event):
        targets = self.listeners.get(event.get("symbol"), set()) if event.get("symbol") else set().union(*self.listeners.values()) if self.listeners else set()
        for queue in list(targets):
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                while not queue.empty():
                    queue.get_nowait()
                queue.put_nowait({"type": "status", "status": "resync_required"})

    async def _process(self, event):
        symbol = event.get("symbol")
        if symbol in self.disabled_symbols:
            return
        if event["type"] == "status":
            if symbol:
                self.bars.pop(symbol, None)
                self.last_ticks.pop(symbol, None)
            else:
                self.bars.clear()
                self.last_ticks.clear()
            await self._broadcast(event)
            return
        if event["type"] == "quote":
            await self.redis.set(f"market:tqsdk:quote:last:{symbol}", json.dumps(event, allow_nan=False))
            await self._broadcast(event)
            return
        timestamp = datetime.fromtimestamp(event["datetime"] / 1e9, timezone.utc).astimezone(BEIJING)
        sessions = event.pop("sessions", [])
        event["time"] = timestamp.isoformat()
        await self.redis.set(f"market:tqsdk:tick:last:{symbol}", json.dumps(event, allow_nan=False))
        await self._broadcast(event)
        if not in_trading_session(timestamp, sessions):
            return
        start = timestamp.replace(minute=timestamp.minute // 5 * 5, second=0, microsecond=0)
        previous = self.last_ticks.get(symbol)
        self.last_ticks[symbol] = (start, event["volume"], self.generation.get(symbol, 0))
        bar = self.bars.get(symbol)
        if previous is None or previous[2] != self.generation.get(symbol, 0):
            self.bars[symbol] = self._new_bar(start, event)
            # A collector started mid-period can still expose a live bar; the
            # caller decides whether to persist it after manual synchronization.
            await self._broadcast({"type": "kline", "symbol": symbol, "data": self._bar_data(self.bars[symbol]), "complete": False})
            return
        if not math.isfinite(event["volume"]) or not math.isfinite(event["open_interest"]) or event["volume"] < previous[1] or start < previous[0]:
            self.bars.pop(symbol, None)
            await self._broadcast({"type": "status", "symbol": symbol, "status": "gap"})
            return
        if start != previous[0]:
            if bar and bar["start"] == previous[0]:
                await self._persist(symbol, bar)
            self.bars.pop(symbol, None)
            if start != previous[0] + timedelta(minutes=5):
                await self._broadcast({"type": "status", "symbol": symbol, "status": "gap"})
            bar = self._new_bar(start, event)
            bar["volume"] = max(0, event["volume"] - previous[1])
            self.bars[symbol] = bar
        elif bar:
            bar.update(high=max(bar["high"], event["last_price"]), low=min(bar["low"], event["last_price"]), close=event["last_price"], volume=bar["volume"] + event["volume"] - previous[1], hold=event["open_interest"])
        if bar:
            await self._broadcast({"type": "kline", "symbol": symbol, "data": self._bar_data(bar)})

    def _bar_data(self, bar):
        return {"date_time": (bar["start"] + timedelta(minutes=5)).isoformat(), **{key: bar[key] for key in ("open", "high", "low", "close", "volume", "hold")}}

    @staticmethod
    def _new_bar(start, event):
        return {"start": start, "open": event["last_price"], "high": event["last_price"], "low": event["last_price"], "close": event["last_price"], "volume": 0, "hold": event["open_interest"]}

    async def _persist(self, symbol, bar):
        async with self.symbol_locks.setdefault(symbol, asyncio.Lock()):
            if symbol in self.disabled_symbols:
                return
            await self._persist_locked(symbol, bar)

    async def _persist_locked(self, symbol, bar):
        async with self.session_factory() as session:
            exchange, contract = split_symbol(symbol)
            data = self._bar_data(bar)
            item = KlineData(date_time=datetime.fromisoformat(data["date_time"]), **{key: Decimal(str(data[key])) for key in ("open", "high", "low", "close", "volume", "hold")})
            await save_klines(session, exchange, contract, [item], overwrite=False)
            await session.commit()
            await self._broadcast({"type": "completed", "symbol": symbol, "data": data})

