import unittest

from app.services.signal_scanner import CandleSignal, ConclusionState, EmaGapState, MacdState, _conclusion


class SignalConclusionTests(unittest.TestCase):
    def test_bullish_ema_uses_nearest_signal(self):
        signals = [{"marker": CandleSignal.BULLISH_ENGULFING, "distance": 4}, {"marker": CandleSignal.BEARISH_ENGULFING, "distance": 1}]
        self.assertEqual(_conclusion(EmaGapState.BULLISH_WEAKENING, signals, MacdState.RED_GROWING)["state"], ConclusionState.NEEDS_ADJUSTMENT)
        self.assertEqual(_conclusion(EmaGapState.BULLISH_GROWING, [{"marker": CandleSignal.LONG_LOWER_SHADOW, "distance": 2}], MacdState.RED_GROWING)["state"], ConclusionState.POTENTIAL_OPPORTUNITY)
        self.assertEqual(_conclusion(EmaGapState.BULLISH_GROWING, [{"marker": CandleSignal.LONG_LOWER_SHADOW, "distance": 2}], MacdState.RED_WEAKENING)["state"], ConclusionState.NEEDS_ADJUSTMENT)

    def test_bearish_ema_reverses_marker_meaning(self):
        self.assertEqual(_conclusion(EmaGapState.BEARISH_GROWING, [{"marker": CandleSignal.LONG_UPPER_SHADOW, "distance": 0}], MacdState.GREEN_GROWING)["state"], ConclusionState.POTENTIAL_OPPORTUNITY)
        self.assertEqual(_conclusion(EmaGapState.BEARISH_WEAKENING, [{"marker": CandleSignal.BULLISH_ENGULFING, "distance": 0}], MacdState.GREEN_WEAKENING)["state"], ConclusionState.NEEDS_ADJUSTMENT)

    def test_missing_context_is_dash(self):
        self.assertEqual(_conclusion(EmaGapState.INSUFFICIENT_DATA, [], MacdState.RED_GROWING)["state"], ConclusionState.NOT_AVAILABLE)

    def test_macd_weakening_matches_actual_scanner_states(self):
        up = [{"marker": CandleSignal.BULLISH_ENGULFING, "distance": 1}]
        down = [{"marker": CandleSignal.BEARISH_ENGULFING, "distance": 0}]
        self.assertEqual(_conclusion(EmaGapState.BULLISH_WEAKENING, up, MacdState.GREEN_WEAKENING)["state"], ConclusionState.POTENTIAL_OPPORTUNITY)
        self.assertEqual(_conclusion(EmaGapState.BEARISH_WEAKENING, down, MacdState.RED_WEAKENING)["state"], ConclusionState.POTENTIAL_OPPORTUNITY)


if __name__ == "__main__":
    unittest.main()
