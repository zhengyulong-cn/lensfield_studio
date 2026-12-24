"""One consumer for all monitored contracts, independent of connected browsers."""

import asyncio
import json
import logging
from collections import defaultdict
from datetime import datetime

from app.infrastructure import alert_repository as repo
from app.infrastructure.kline_repository import BEIJING, get_aggregation_klines, split_symbol
from app.services.alert_signals import CHANNEL_KINDS, PERIODS, PRICE_KINDS, SignalWindow, channel_cross, price_cross, trading_day

logger = logging.getLogger(__name__)


class AlertService:
    def __init__(self, realtime):
        self.market = realtime
        self.sessions = realtime.session_factory
        self.queue = asyncio.Queue(maxsize=10000)
        self.rules = {}
        self.windows = {}
        self.prices = {}
        self.channel_prices = {}
        self.tick_times = {}
        self.seen = {}
        self.clients = set()
        self.lock = asyncio.Lock()
        self.tasks = []

    async def start(self):
        await self.refresh()
        self.tasks = [asyncio.create_task(self.consume()), asyncio.create_task(self.cleanup())]

    async def close(self):
        for task in self.tasks:
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        for symbol in self.rules:
            self.detach(symbol)

    def detach(self, symbol):
        listeners = self.market.listeners.get(symbol)
        if listeners:
            listeners.discard(self.queue)
            if not listeners:
                del self.market.listeners[symbol]
        self.prices.pop(symbol, None)
        self.tick_times.pop(symbol, None)
        self.windows.pop(symbol, None)

    async def refresh(self):
        async with self.lock:
            async with self.sessions() as session:
                rows = (await session.execute(repo.active_rules())).mappings().all()
            grouped = defaultdict(list)
            for row in rows:
                grouped[f"{row['exchange']}.{row['contract']}"].append(row)
            for symbol in self.rules.keys() - grouped.keys():
                self.detach(symbol)
            previous = self.rules
            self.rules = dict(grouped)
            versions = {rule["id"]: rule["revision"] for rule in rows}
            self.seen = {key: value for key, value in self.seen.items() if versions.get(key[0]) == key[1]}
            self.channel_prices = {key: value for key, value in self.channel_prices.items()
                                   if versions.get(key[0]) == key[1]}
            for symbol in grouped.keys() - previous.keys():
                self.market.listeners.setdefault(symbol, set()).add(self.queue)
                bar = self.market.bars.get(symbol)
                if bar:
                    self.prices[symbol] = bar["close"]
                else:
                    try:
                        raw = await self.market.redis.get(f"market:tqsdk:quote:last:{symbol}")
                        if raw:
                            self.prices[symbol] = json.loads(raw)["last_price"]
                    except Exception:
                        logger.exception("Cannot initialize price for %s", symbol)

    async def cleanup(self):
        while True:
            await asyncio.sleep(30)
            try:
                if any(rule["expires_at"] <= repo.now()
                       for rules in self.rules.values() for rule in rules):
                    await self.refresh()
            except Exception:
                logger.exception("Alert cleanup failed")

    async def consume(self):
        while True:
            event = await self.queue.get()
            try:
                async with self.lock:
                    await self.process(event)
            except Exception:
                logger.exception("Alert evaluation failed for %s", event.get("symbol"))

    async def process(self, event):
        symbol = event.get("symbol")
        if event["type"] == "status":
            if symbol:
                self.channel_prices = {key: value for key, value in self.channel_prices.items()
                                       if value[0] != symbol}
            else:
                self.channel_prices.clear()
            if symbol:
                self.windows.pop(symbol, None)
                if event.get("status") != "gap":
                    self.prices.pop(symbol, None)
                    self.tick_times.pop(symbol, None)
            else:
                self.windows.clear()
                self.prices.clear()
                self.tick_times.clear()
            return
        rules = self.rules.get(symbol)
        if not rules or symbol not in self.market.symbols:
            return
        if event["type"] == "quote":
            self.prices.setdefault(symbol, event["last_price"])
            return
        if event["type"] not in ("tick", "kline"):
            return
        now = repo.now()
        if event["type"] == "tick":
            time = datetime.fromisoformat(event["time"]).astimezone(BEIJING).replace(tzinfo=None)
            self.tick_times[symbol] = time
        else:
            time = self.tick_times.get(symbol, now)
        active = [rule for rule in rules if rule["reset_at"] <= time and rule["expires_at"] > max(time, now)]
        if event["type"] == "tick":
            price = event["last_price"]
            previous = self.prices.get(symbol)
            self.prices[symbol] = price
            bucket = time.replace(minute=time.minute // 5 * 5, second=0, microsecond=0)
            for rule in active:
                kind = rule["kind"]
                config = rule["config"]
                if kind in CHANNEL_KINDS:
                    identity = (rule["id"], rule["revision"])
                    last = self.channel_prices.get(identity)
                    self.channel_prices[identity] = (symbol, price)
                    if channel_cross(last[1] if last else None, price, float(config["lower_price"]),
                                     float(config["upper_price"]), kind):
                        label = "进入" if kind == "channel_enter" else "离开"
                        await self.fire(rule, "price", bucket, price,
                                        f"{label}通道 [{config['lower_price']}, {config['upper_price']}]", time)
                    continue
                if kind == "position":
                    kind = "price_down" if config["direction"] == "long" else "price_up"
                if kind in PRICE_KINDS:
                    level = config["stop_price"] if rule["kind"] == "position" else config["price"]
                    cross = price_cross(previous, price, float(level), kind)
                    if cross:
                        label = "止损价" if rule["kind"] == "position" else "价格"
                        await self.fire(rule, "price", bucket, price, f"{cross}{label} {level}", time)
            return
        periods = defaultdict(list)
        for rule in active:
            if rule["kind"] == "position":
                for period in (300, 1800):
                    periods[period].append(rule)
            elif rule["kind"] not in PRICE_KINDS | CHANNEL_KINDS:
                periods[rule["config"]["period"]].append(rule)
        if not periods:
            return
        data = event["data"]
        end = datetime.fromisoformat(data["date_time"])
        key = (end, self.market.generation.get(symbol, 0), frozenset(periods))
        cached = self.windows.get(symbol)
        if not cached or cached[0] != key:
            async with self.sessions() as session:
                rows = await get_aggregation_klines(session, *split_symbol(symbol), 1000 * (max(periods) // 300) + 200)
            history = [bar for bar in rows if bar.date_time < end]
            windows = await asyncio.to_thread(
                lambda: {period: SignalWindow(history, end, period) for period in periods}
            )
            self.windows[symbol] = (key, windows)
        else:
            windows = cached[1]
        for period, matches in periods.items():
            window = windows[period]
            signals = window.evaluate(data)
            for rule in matches:
                kind = rule["kind"]
                if kind == "position":
                    kind = "bearish" if rule["config"]["direction"] == "long" else "bullish"
                if kind in signals:
                    await self.fire(rule, str(period), window.bucket, data["close"],
                                    f"{PERIODS[period]} {signals[kind]}", time)

    async def fire(self, rule, condition, bucket, price, reason, time):
        if rule["frequency"] == "daily":
            key = trading_day(time).isoformat()
        elif rule["frequency"] == "once":
            key = "once"
        else:
            key = bucket.isoformat()
        revision = rule["revision"]
        if revision:
            if rule["frequency"] == "bar":
                key = bucket.strftime("%Y%m%d%H%M%S")
            key = f"{revision}:{key}"
        identity = (rule["id"], revision, condition)
        if self.seen.get(identity) == key:
            return
        if rule["kind"] == "position":
            side = "多" if rule["config"]["direction"] == "long" else "空"
            reason = f"{side}单 · {reason} · 成本 {rule['config']['cost']}"
        async with self.sessions() as session:
            created = await repo.record(session, rule, condition, key, price, reason, time)
        self.seen[identity] = key
        if created:
            for client in self.clients:
                client.set()
            if rule["frequency"] == "once":
                self.retire(rule)
                self.seen.pop(identity, None)

    def retire(self, rule):
        symbol = f"{rule['exchange']}.{rule['contract']}"
        self.channel_prices.pop((rule["id"], rule["revision"]), None)
        self.rules[symbol] = [item for item in self.rules[symbol] if item["id"] != rule["id"]]
        if not self.rules[symbol]:
            del self.rules[symbol]
            self.detach(symbol)
