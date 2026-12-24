"""Intrabar signals using the chart's five-minute aggregation and indicator periods."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal

from app.services.data_provider.data_models import KlineData
from app.services.kline_aggregation import _trading_day, aggregate_by_count

PERIODS = {300: "5F", 900: "15F", 1800: "30F", 3600: "1H", 10800: "3H"}
PRICE_KINDS = {"price_up", "price_down", "price_cross"}
CHANNEL_KINDS = {"channel_enter", "channel_exit"}


def channel_cross(previous: float | None, price: float, lower: float, upper: float, kind: str) -> bool:
    if previous is None:
        return False
    enters = (previous < lower <= price) or (previous > upper >= price)
    leaves = (previous <= upper < price and previous >= lower) or (
        previous >= lower > price and previous <= upper
    ) or (previous < lower and price > upper) or (previous > upper and price < lower)
    return enters if kind == "channel_enter" else leaves


def trading_day(time: datetime):
    day = time.date() + timedelta(days=int(time.hour >= 21))
    return day + timedelta(days=7 - day.weekday()) if day.weekday() >= 5 else day


def price_cross(previous: float | None, price: float, level: float, kind: str):
    if previous is None:
        return None
    if previous < level <= price and kind in ("price_up", "price_cross"):
        return "上穿"
    if previous > level >= price and kind in ("price_down", "price_cross"):
        return "下穿"
    return None


def ema(previous: float, value: float, period: int):
    if previous == value:
        return previous
    alpha = 2 / (period + 1)
    return alpha * value + (1 - alpha) * previous


@dataclass(frozen=True)
class Averages:
    fast: float
    medium: float
    slow: float
    dea: float

    def advance(self, price: float):
        fast = ema(self.fast, price, 4)
        medium = ema(self.medium, price, 20)
        return Averages(fast, medium, ema(self.slow, price, 120), ema(self.dea, fast - medium, 12))

    @property
    def macd(self):
        return self.fast - self.medium - self.dea


class SignalWindow:
    def __init__(self, rows: list[KlineData], end: datetime, period: int):
        factor = period // 300
        today = _trading_day(end)
        count = 0
        for bar in reversed(rows):
            if _trading_day(bar.date_time) != today:
                break
            count += 1
        partial = count % factor
        prefix = rows[-partial:] if partial else []
        self.bucket = prefix[0].date_time if prefix else end
        self.open = prefix[0].open if prefix else None
        self.high = max((bar.high for bar in prefix), default=None)
        self.low = min((bar.low for bar in prefix), default=None)
        completed = rows[:-partial] if partial else rows
        history = aggregate_by_count(completed, factor, 1000) if factor > 1 else completed[-1000:]
        self.down = self.up = self.averages = None
        self.bulls = self.bears = 0
        self.body_sum = sum((abs(bar.close - bar.open) for bar in history[-149:]), Decimal(0)) if len(history) >= 149 else None
        for bar in history:
            price = float(bar.close)
            self.averages = self.averages.advance(price) if self.averages else Averages(price, price, price, 0)
            if bar.close <= bar.open:
                self.down = bar
            if bar.close >= bar.open:
                self.up = bar
            self.bulls = self.bulls + 1 if self.down and bar.high > self.down.high and bar.close > self.down.open else 0
            self.bears = self.bears + 1 if self.up and bar.low < self.up.low and bar.close < self.up.open else 0

    def evaluate(self, data: dict) -> dict[str, str]:
        opening = self.open if self.open is not None else Decimal(str(data["open"]))
        high, low, close = (Decimal(str(data[key])) for key in ("high", "low", "close"))
        if self.high is not None:
            high, low = max(high, self.high), min(low, self.low)
        bullish, bearish = [], []
        if close > opening and self.down and high > self.down.high and close > self.down.open and self.bulls < 2:
            bullish.append("阳包阴")
        if close < opening and self.up and low < self.up.low and close < self.up.open and self.bears < 1:
            bearish.append("阴包阳")
        if self.body_sum is not None:
            threshold = (self.body_sum + abs(close - opening)) * 2 / 150
            if min(opening, close) - low > threshold:
                bullish.append("滞跌")
            if high - max(opening, close) > threshold:
                bearish.append("滞涨")
        signals = {}
        if bullish:
            signals["bullish"] = "、".join(bullish)
        if bearish:
            signals["bearish"] = "、".join(bearish)
        previous = self.averages
        if previous:
            current = previous.advance(float(close))
            if previous.medium <= previous.slow and current.medium > current.slow:
                signals["ema_up"] = "EMA20 上穿 EMA120"
            if previous.medium >= previous.slow and current.medium < current.slow:
                signals["ema_down"] = "EMA20 下穿 EMA120"
            if previous.macd <= 0 < current.macd:
                signals["macd_up"] = "MACD 金叉"
            if previous.macd >= 0 > current.macd:
                signals["macd_down"] = "MACD 死叉"
        return signals
