"""Trading-session-aware aggregation of stored five-minute bars."""

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from app.services.data_provider.data_models import KlineData

BEIJING = timezone(timedelta(hours=8))


def _trading_day(value: datetime) -> date:
    local = value.date()
    if value.hour >= 21:
        return local + timedelta(days=1)
    return local


def aggregate_by_count(data: list[KlineData], bars_per_candle: int, limit: int = 500, *, complete_only: bool = False) -> list[KlineData]:
    if not data:
        return []
    by_day: dict[date, list[KlineData]] = defaultdict(list)
    for value in data:
        by_day[_trading_day(value.date_time)].append(value)
    result: list[KlineData] = []
    for day, rows in by_day.items():
        rows.sort(key=lambda item: item.date_time)
        for offset in range(0, len(rows), bars_per_candle):
            bucket = rows[offset:offset + bars_per_candle]
            if complete_only and len(bucket) < bars_per_candle and day == max(by_day):
                continue
            result.append(KlineData(
                date_time=bucket[-1].date_time,
                open=bucket[0].open,
                high=max(row.high for row in bucket),
                low=min(row.low for row in bucket),
                close=bucket[-1].close,
                volume=sum((row.volume for row in bucket), Decimal("0")),
                hold=bucket[-1].hold,
            ))
    return sorted(result, key=lambda item: item.date_time)[-limit:]


def aggregate_30m(data: list[KlineData], limit: int = 500) -> list[KlineData]:
    return aggregate_by_count(data, 6, limit)
