import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.services.data_provider.data_models import KlineData
from app.services.kline_aggregation import aggregate_30m, aggregate_by_count

BEIJING = timezone(timedelta(hours=8))


def bar(value: str, hour: int, minute: int, day: int = 3) -> KlineData:
    timestamp = datetime(2026, 1, day, hour, minute, tzinfo=BEIJING)
    price = Decimal(value)
    return KlineData(timestamp, price, price, price, price, Decimal("1"), Decimal("2"))


class KlineAggregationTests(unittest.TestCase):
    def test_night_and_day_targets(self):
        data = [bar(str(index), 21, 5 + index * 5, 2) for index in range(6)]
        data.extend([bar("10", 9, 5), bar("11", 9, 10), bar("12", 9, 15), bar("13", 9, 20), bar("14", 9, 25), bar("15", 9, 30)])
        result = aggregate_30m(data)
        self.assertEqual([item.date_time.strftime("%H:%M") for item in result], ["21:30", "09:30"])
        self.assertEqual(result[0].open, Decimal("0"))
        self.assertEqual(result[0].close, Decimal("5"))

    def test_break_does_not_reset_six_bar_count(self):
        data = [bar(str(index), 10, 15 + index * 5, 3) for index in range(3)]
        data.extend([bar(str(index + 3), 10, 35 + index * 5, 3) for index in range(3)])
        result = aggregate_30m(data)
        self.assertEqual([item.date_time.strftime("%H:%M") for item in result], ["10:45"])

    def test_other_periods_use_real_row_counts(self):
        start = datetime(2026, 1, 3, 9, 5, tzinfo=BEIJING)
        data = [KlineData(start + timedelta(minutes=5 * index), *[Decimal(index)] * 4, Decimal('1'), Decimal('2')) for index in range(36)]
        self.assertEqual(len(aggregate_by_count(data, 3)), 12)
        self.assertEqual(len(aggregate_by_count(data, 12)), 3)
        self.assertEqual(len(aggregate_by_count(data, 36)), 1)
        self.assertEqual(aggregate_by_count(data, 3)[0].date_time.strftime("%H:%M"), "09:15")

    def test_complete_only_excludes_latest_incomplete_aggregate(self):
        data = [bar(str(index), 9, 5 + index * 5) for index in range(11)]
        self.assertEqual(len(aggregate_by_count(data, 6)), 2)
        self.assertEqual(len(aggregate_by_count(data, 6, complete_only=True)), 1)
        data.append(bar("11", 10, 0))
        self.assertEqual(len(aggregate_by_count(data, 6, complete_only=True)), 2)


if __name__ == "__main__":
    unittest.main()
