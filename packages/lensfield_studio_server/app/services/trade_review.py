"""Locate executions on stored 5-minute bars before mapping to the chart period."""

from bisect import bisect_left
from datetime import datetime, timedelta

from pydantic import BaseModel

from app.services.data_provider.data_models import KlineData
from app.services.kline_aggregation import aggregate_by_count


class ReviewWindow(BaseModel):
    candles: list[KlineData]
    base_times: list[datetime]
    open_bar: datetime | None
    close_bar: datetime | None


def review_window(rows: list[KlineData], factor: int, opened: datetime, closed: datetime | None):
    candles = rows if factor == 1 else aggregate_by_count(rows, factor, len(rows))

    def locate(timestamp: datetime | None) -> datetime | None:
        if timestamp is None:
            return None
        # End-stamped bars include a fill exactly at the close. Allow the session open too.
        index = bisect_left(rows, timestamp, key=lambda row: row.date_time)
        if index == len(rows) or rows[index].date_time - timestamp > timedelta(minutes=5):
            return None
        bucket = bisect_left(candles, rows[index].date_time, key=lambda row: row.date_time)
        return candles[bucket].date_time

    return ReviewWindow(candles=candles, base_times=[row.date_time for row in rows],
                        open_bar=locate(opened), close_bar=locate(closed))
