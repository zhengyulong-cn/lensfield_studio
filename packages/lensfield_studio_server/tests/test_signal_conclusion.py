import unittest

from app.services.signal_scanner import CandleSignal, ConclusionState, MacdState, _conclusion


class SignalConclusionTests(unittest.TestCase):
    def test_nearest_signal_controls_direction(self):
        signals = [{"marker": CandleSignal.BULLISH_ENGULFING, "distance": 4}, {"marker": CandleSignal.BEARISH_ENGULFING, "distance": 1}]
        self.assertEqual(_conclusion(signals, MacdState.GREEN_GROWING)["state"], ConclusionState.POTENTIAL_OPPORTUNITY)
        self.assertEqual(_conclusion(signals, MacdState.RED_GROWING)["state"], ConclusionState.NEEDS_ADJUSTMENT)

    def test_macd_filter_for_each_marker(self):
        for marker in (CandleSignal.BULLISH_ENGULFING, CandleSignal.LONG_LOWER_SHADOW):
            for macd in MacdState:
                with self.subTest(marker=marker, macd=macd):
                    expected = ConclusionState.POTENTIAL_OPPORTUNITY if macd in (MacdState.GREEN_WEAKENING, MacdState.RED_GROWING) else ConclusionState.NEEDS_ADJUSTMENT
                    self.assertEqual(_conclusion([{"marker": marker, "distance": 0}], macd)["state"], expected)
        for marker in (CandleSignal.BEARISH_ENGULFING, CandleSignal.LONG_UPPER_SHADOW):
            for macd in MacdState:
                with self.subTest(marker=marker, macd=macd):
                    expected = ConclusionState.POTENTIAL_OPPORTUNITY if macd in (MacdState.RED_WEAKENING, MacdState.GREEN_GROWING) else ConclusionState.NEEDS_ADJUSTMENT
                    self.assertEqual(_conclusion([{"marker": marker, "distance": 0}], macd)["state"], expected)

    def test_missing_signal_is_dash(self):
        self.assertEqual(_conclusion([], MacdState.RED_GROWING)["state"], ConclusionState.NOT_AVAILABLE)


if __name__ == "__main__":
    unittest.main()
