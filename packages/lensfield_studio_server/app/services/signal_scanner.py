"""Technical signal calculations for 30-minute futures bars."""

from decimal import Decimal
from enum import StrEnum
from typing import Any

from app.services.data_provider.data_models import KlineData

SHADOW_PERIOD = 150


class EmaGapState(StrEnum):
    BULLISH_GROWING = "BULLISH_GROWING"
    BULLISH_WEAKENING = "BULLISH_WEAKENING"
    BEARISH_GROWING = "BEARISH_GROWING"
    BEARISH_WEAKENING = "BEARISH_WEAKENING"
    BULLISH = "BULLISH"
    BEARISH = "BEARISH"
    INSUFFICIENT_DATA = "INSUFFICIENT_DATA"


class MacdState(StrEnum):
    RED_GROWING = "RED_GROWING"
    RED_WEAKENING = "RED_WEAKENING"
    GREEN_GROWING = "GREEN_GROWING"
    GREEN_WEAKENING = "GREEN_WEAKENING"
    NO_CONTINUOUS_CHANGE = "NO_CONTINUOUS_CHANGE"
    INSUFFICIENT_DATA = "INSUFFICIENT_DATA"


class CandleSignal(StrEnum):
    BULLISH_ENGULFING = "BULLISH_ENGULFING"
    BEARISH_ENGULFING = "BEARISH_ENGULFING"
    LONG_LOWER_SHADOW = "LONG_LOWER_SHADOW"
    LONG_UPPER_SHADOW = "LONG_UPPER_SHADOW"


class ConclusionState(StrEnum):
    POTENTIAL_OPPORTUNITY = "POTENTIAL_OPPORTUNITY"
    NEEDS_ADJUSTMENT = "NEEDS_ADJUSTMENT"
    NOT_AVAILABLE = "NOT_AVAILABLE"


class AdxMode(StrEnum):
    CONVERGING = "CONVERGING"
    EXPANDING = "EXPANDING"
    UNKNOWN = "UNKNOWN"


class AdxState(StrEnum):
    HIGH_CONVERGING = "HIGH_CONVERGING"
    HIGH_EXPANDING = "HIGH_EXPANDING"
    ULTRA_LOW_DORMANT = "ULTRA_LOW_DORMANT"
    LOW_CONVERGING = "LOW_CONVERGING"
    LOW_EXPANDING = "LOW_EXPANDING"
    UNKNOWN = "UNKNOWN"


STATE_LABELS = {
    EmaGapState.BULLISH_GROWING: "多头生长", EmaGapState.BULLISH_WEAKENING: "多头衰弱",
    EmaGapState.BEARISH_GROWING: "空头生长", EmaGapState.BEARISH_WEAKENING: "空头衰弱",
    EmaGapState.BULLISH: "多头", EmaGapState.BEARISH: "空头", EmaGapState.INSUFFICIENT_DATA: "数据不足",
    MacdState.RED_GROWING: "红柱增强", MacdState.RED_WEAKENING: "红柱减弱",
    MacdState.GREEN_GROWING: "绿柱增强", MacdState.GREEN_WEAKENING: "绿柱减弱",
    MacdState.NO_CONTINUOUS_CHANGE: "无连续变化", MacdState.INSUFFICIENT_DATA: "数据不足",
    ConclusionState.POTENTIAL_OPPORTUNITY: "潜在机会", ConclusionState.NEEDS_ADJUSTMENT: "继续调整", ConclusionState.NOT_AVAILABLE: "-",
}

CANDLE_MARKERS = {
    CandleSignal.BULLISH_ENGULFING: "⏫", CandleSignal.BEARISH_ENGULFING: "⏬",
    CandleSignal.LONG_LOWER_SHADOW: "👆", CandleSignal.LONG_UPPER_SHADOW: "👇",
}

ADX_LABELS = {
    AdxState.HIGH_CONVERGING: "高位收敛",
    AdxState.HIGH_EXPANDING: "高位发散",
    AdxState.ULTRA_LOW_DORMANT: "超低位沉寂",
    AdxState.LOW_CONVERGING: "低位收敛",
    AdxState.LOW_EXPANDING: "低位发散",
    AdxState.UNKNOWN: "数据不足",
}


def _ema(values: list[Decimal], period: int) -> list[Decimal]:
    if not values:
        return []
    alpha = Decimal("2") / Decimal(period + 1)
    result = [values[0]]
    for value in values[1:]:
        result.append((value - result[-1]) * alpha + result[-1])
    return result


def _trend(values: list[Decimal], increasing: bool) -> bool:
    return len(values) >= 3 and all(
        (values[index] > values[index - 1] if increasing else values[index] < values[index - 1])
        for index in range(1, 3)
    )


def _condition_one(closes: list[Decimal]) -> dict[str, Any]:
    ema20 = _ema(closes, 20)
    ema120 = _ema(closes, 120)
    differences = [short - long for short, long in zip(ema20, ema120)]
    state: EmaGapState | None = None
    previous_sign = 0
    for index, difference in enumerate(differences):
        sign = 1 if difference > 0 else -1 if difference < 0 else 0
        if sign == 0:
            continue
        if previous_sign == 1 and sign == -1:
            state = EmaGapState.BEARISH_GROWING
        elif previous_sign == -1 and sign == 1:
            state = EmaGapState.BULLISH_GROWING
        elif sign == 1:
            recent = differences[max(0, index - 2): index + 1]
            if _trend(recent, True):
                state = EmaGapState.BULLISH_GROWING
            elif _trend(recent, False):
                state = EmaGapState.BULLISH_WEAKENING
            elif state is None:
                state = EmaGapState.BULLISH
        else:
            recent = differences[max(0, index - 2): index + 1]
            if _trend(recent, False):
                state = EmaGapState.BEARISH_GROWING
            elif _trend(recent, True):
                state = EmaGapState.BEARISH_WEAKENING
            elif state is None:
                state = EmaGapState.BEARISH
        previous_sign = sign
    return {
        "state": state or EmaGapState.INSUFFICIENT_DATA,
        "stateLabel": STATE_LABELS[state or EmaGapState.INSUFFICIENT_DATA],
        "ema20": ema20[-1] if ema20 else None,
        "ema120": ema120[-1] if ema120 else None,
        "difference": differences[-1] if differences else None,
    }


def _condition_two(bars: list[KlineData]) -> dict[str, Any]:
    if not bars:
        return {"signals": []}
    bullish: list[dict[str, Any]] = []
    bearish: list[dict[str, Any]] = []
    lower_shadow: list[dict[str, Any]] = []
    upper_shadow: list[dict[str, Any]] = []
    bodies = [abs(bar.open - bar.close) for bar in bars]
    bullish_count = 0
    bearish_count = 0
    for index, bar in enumerate(bars):
        previous_down = next((position for position in range(index, -1, -1) if bars[position].close <= bars[position].open), None)
        previous_up = next((position for position in range(index, -1, -1) if bars[position].close >= bars[position].open), None)
        bullish_raw = previous_down is not None and bar.high > bars[previous_down].high and bar.close > max(bars[previous_down].open, bars[previous_down].close)
        bearish_raw = previous_up is not None and bar.low < bars[previous_up].low and bar.close < min(bars[previous_up].open, bars[previous_up].close)
        bullish_count = bullish_count + 1 if bullish_raw else 0
        bearish_count = bearish_count + 1 if bearish_raw else 0
        if bullish_raw and bullish_count <= 2:
            bullish.append({"marker": CandleSignal.BULLISH_ENGULFING, "markerLabel": CANDLE_MARKERS[CandleSignal.BULLISH_ENGULFING], "time": bar.date_time, "distance": len(bars) - 1 - index})
        if bearish_raw and bearish_count <= 1:
            bearish.append({"marker": CandleSignal.BEARISH_ENGULFING, "markerLabel": CANDLE_MARKERS[CandleSignal.BEARISH_ENGULFING], "time": bar.date_time, "distance": len(bars) - 1 - index})
        if index >= SHADOW_PERIOD - 1:
            average_body = sum(bodies[index - SHADOW_PERIOD + 1: index + 1], Decimal("0")) / Decimal(SHADOW_PERIOD)
            upper = bar.high - (bar.close if bar.close > bar.open else bar.open)
            lower = (bar.open if bar.close > bar.open else bar.close) - bar.low
            if lower > Decimal("2") * average_body:
                lower_shadow.append({"marker": CandleSignal.LONG_LOWER_SHADOW, "markerLabel": CANDLE_MARKERS[CandleSignal.LONG_LOWER_SHADOW], "time": bar.date_time, "distance": len(bars) - 1 - index})
            if upper > Decimal("2") * average_body:
                upper_shadow.append({"marker": CandleSignal.LONG_UPPER_SHADOW, "markerLabel": CANDLE_MARKERS[CandleSignal.LONG_UPPER_SHADOW], "time": bar.date_time, "distance": len(bars) - 1 - index})
    signals = [items[-1] for items in (bullish, bearish, lower_shadow, upper_shadow) if items]
    return {"signals": signals}


def _condition_three(closes: list[Decimal]) -> dict[str, Any]:
    fast = _ema(closes, 4)
    slow = _ema(closes, 20)
    diff = [short - long for short, long in zip(fast, slow)]
    dea = _ema(diff, 12)
    histogram = [(left - right) * Decimal("2") for left, right in zip(diff, dea)]
    state: MacdState = MacdState.INSUFFICIENT_DATA
    recent = histogram[-3:]
    if len(recent) == 3:
        current = recent[-1]
        increasing = _trend(recent, True)
        decreasing = _trend(recent, False)
        if current > 0 and increasing:
            state = MacdState.RED_GROWING
        elif current > 0 and decreasing:
            state = MacdState.RED_WEAKENING
        elif current < 0 and decreasing:
            state = MacdState.GREEN_GROWING
        elif current < 0 and increasing:
            state = MacdState.GREEN_WEAKENING
        else:
            state = MacdState.NO_CONTINUOUS_CHANGE
    return {"state": state, "stateLabel": STATE_LABELS[state], "histogram": histogram[-1] if histogram else None}


def _condition_four(bars: list[KlineData], period: int = 20, threshold: Decimal = Decimal("20")) -> dict[str, Any]:
    if len(bars) < period + 3:
        return {"state": AdxState.UNKNOWN, "stateLabel": ADX_LABELS[AdxState.UNKNOWN], "adx": None, "mode": AdxMode.UNKNOWN}
    highs = [bar.high for bar in bars]
    lows = [bar.low for bar in bars]
    closes = [bar.close for bar in bars]
    true_ranges = [max(highs[index] - lows[index], abs(highs[index] - closes[index - 1]), abs(lows[index] - closes[index - 1])) for index in range(1, len(bars))]
    plus_dm = [max(highs[index] - highs[index - 1], Decimal("0")) if highs[index] - highs[index - 1] > lows[index - 1] - lows[index] else Decimal("0") for index in range(1, len(bars))]
    minus_dm = [max(lows[index - 1] - lows[index], Decimal("0")) if lows[index - 1] - lows[index] > highs[index] - highs[index - 1] else Decimal("0") for index in range(1, len(bars))]
    smooth_tr = _ema(true_ranges, period)
    smooth_plus = _ema(plus_dm, period)
    smooth_minus = _ema(minus_dm, period)
    dx = []
    for tr, plus, minus in zip(smooth_tr, smooth_plus, smooth_minus):
        di_plus = plus / tr * Decimal("100") if tr else Decimal("0")
        di_minus = minus / tr * Decimal("100") if tr else Decimal("0")
        total = di_plus + di_minus
        dx.append(abs(di_plus - di_minus) / total * Decimal("100") if total else Decimal("0"))
    adx_values = _ema(dx, period)
    mode = AdxMode.UNKNOWN
    for index in range(2, len(adx_values)):
        recent = adx_values[index - 2:index + 1]
        if _trend(recent, True):
            mode = AdxMode.EXPANDING
        elif _trend(recent, False):
            mode = AdxMode.CONVERGING
    current = adx_values[-1]
    if current < Decimal("15"):
        state = AdxState.ULTRA_LOW_DORMANT
    elif current <= threshold:
        state = AdxState.LOW_EXPANDING if mode == AdxMode.EXPANDING else AdxState.LOW_CONVERGING if mode == AdxMode.CONVERGING else AdxState.UNKNOWN
    else:
        state = AdxState.HIGH_EXPANDING if mode == AdxMode.EXPANDING else AdxState.HIGH_CONVERGING if mode == AdxMode.CONVERGING else AdxState.UNKNOWN
    return {"state": state, "stateLabel": ADX_LABELS[state], "adx": current, "mode": mode}


def scan_bars(symbol: str, bars: list[KlineData]) -> dict[str, Any]:
    if not bars:
        return {"symbol": symbol, "error": "暂无 30 分钟 K 线数据"}
    closes = [bar.close for bar in bars]
    ema_gap = _condition_one(closes) if len(bars) >= 120 else {"state": EmaGapState.INSUFFICIENT_DATA, "stateLabel": "数据不足（至少120根）"}
    engulfing = {**_condition_two(bars), "shadow_ready": len(bars) >= SHADOW_PERIOD}
    macd = _condition_three(closes) if len(bars) >= 20 else {"state": MacdState.INSUFFICIENT_DATA, "stateLabel": "数据不足（至少20根）"}
    adx = _condition_four(bars)
    conclusion = _conclusion(ema_gap["state"], engulfing["signals"], macd["state"])
    return {
        "symbol": symbol,
        "time": bars[-1].date_time,
        "emaGap": ema_gap,
        "engulfing": engulfing,
        "macd": macd,
        "adx": adx,
        "conclusion": conclusion,
    }


def _conclusion(ema_state: str, signals: list[dict[str, Any]], macd_state: str) -> dict[str, Any]:
    """Apply EMA direction, candle marker, and MACD filters to one conclusion."""
    if ema_state == EmaGapState.INSUFFICIENT_DATA or not isinstance(ema_state, EmaGapState) or not signals:
        return {"state": ConclusionState.NOT_AVAILABLE, "stateLabel": STATE_LABELS[ConclusionState.NOT_AVAILABLE], "marker": None, "distance": None}
    nearest = min(signals, key=lambda signal: signal["distance"])
    bullish_ema = ema_state in {EmaGapState.BULLISH, EmaGapState.BULLISH_GROWING, EmaGapState.BULLISH_WEAKENING}
    bullish_marker = nearest["marker"] in {CandleSignal.BULLISH_ENGULFING, CandleSignal.LONG_LOWER_SHADOW}
    ema_aligned = bullish_marker == bullish_ema
    macd_aligned = (
        macd_state in {MacdState.GREEN_WEAKENING, MacdState.RED_GROWING} if bullish_marker
        else macd_state in {MacdState.RED_WEAKENING, MacdState.GREEN_GROWING}
    )
    state = ConclusionState.POTENTIAL_OPPORTUNITY if ema_aligned and macd_aligned else ConclusionState.NEEDS_ADJUSTMENT
    return {
        "state": state,
        "stateLabel": STATE_LABELS[state],
        "marker": nearest["marker"],
        "markerLabel": nearest.get("markerLabel", CANDLE_MARKERS[nearest["marker"]]),
        "distance": nearest["distance"],
        "time": nearest.get("time"),
        "ema_aligned": ema_aligned,
        "macd_aligned": macd_aligned,
    }
