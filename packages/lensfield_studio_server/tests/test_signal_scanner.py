import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.services.data_provider.data_models import KlineData
from app.services.signal_scanner import EmaGapState, MacdState, CandleSignal, _condition_one, _condition_two, _condition_three, _trend, scan_bars


def candle(index, open_price, close, high, low):
    return KlineData(datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(minutes=30 * index), *map(Decimal, (open_price, close, high, low, "1", "1")))


class ScannerTests(unittest.TestCase):
    def test_shadow_requires_150_bars(self):
        bars = [candle(index, '10', '11', '11', '10') for index in range(149)]
        self.assertFalse(scan_bars('DCE.x', bars)['engulfing']['shadow_ready'])
        bars.append(candle(149, '10', '11', '11', '5'))
        result = scan_bars('DCE.x', bars)['engulfing']
        self.assertTrue(result['shadow_ready'])
        self.assertTrue(any(signal['marker'] == CandleSignal.LONG_LOWER_SHADOW and signal['distance'] == 0 for signal in result['signals']))

    def test_three_values_require_two_strict_changes(self):
        self.assertTrue(_trend(list(map(Decimal, [1, 2, 3])), True))
        self.assertFalse(_trend(list(map(Decimal, [1, 3, 2])), True))
        self.assertFalse(_trend(list(map(Decimal, [1, 1, 2])), True))

    def test_ema_growing_and_falling(self):
        rising = [Decimal(index) for index in range(1, 150)]
        self.assertEqual(_condition_one(rising)["state"], EmaGapState.BULLISH_GROWING)
        self.assertEqual(_condition_one(list(reversed(rising)))["state"], EmaGapState.BEARISH_GROWING)
        self.assertEqual(scan_bars("DCE.x", [])["error"], "暂无 30 分钟 K 线数据")

    def test_scan_result_uses_ema_gap_field(self):
        result = scan_bars('DCE.x', [candle(0, '10', '11', '11', '10')])
        self.assertIn('emaGap', result)
        self.assertNotIn('ema', result)

    def test_first_two_bullish_and_first_bearish(self):
        bars = [candle(0, '10', '9', '10', '8'), candle(1, '9', '11', '12', '9'), candle(2, '11', '12', '13', '10'), candle(3, '12', '13', '14', '11')]
        signals = _condition_two(bars)['signals']
        bullish = next(signal for signal in signals if signal['marker'] == CandleSignal.BULLISH_ENGULFING)
        self.assertEqual(bullish['time'], bars[2].date_time)
        self.assertEqual(bullish['distance'], 1)

    def test_macd_does_not_claim_change_with_insufficient_history(self):
        self.assertEqual(_condition_three([Decimal('1')])['state'], MacdState.INSUFFICIENT_DATA.value)

    def test_macd_sign_change_uses_current_colour_and_magnitude(self):
        self.assertEqual(_condition_three([Decimal('1'), Decimal('1.1'), Decimal('1.2')])['state'], MacdState.RED_GROWING.value)
        # The final bar changes from a small red bar to a larger green bar.
        self.assertEqual(_condition_three([Decimal('1'), Decimal('1.1'), Decimal('-2')])['state'], MacdState.GREEN_GROWING)
        self.assertEqual(_condition_three([Decimal('-1'), Decimal('-1.1'), Decimal('2')])['state'], MacdState.RED_GROWING)


if __name__ == '__main__':
    unittest.main()
