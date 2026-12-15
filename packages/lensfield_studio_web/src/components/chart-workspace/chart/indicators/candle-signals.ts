import { createSeriesMarkers } from 'lightweight-charts'
import type { CandlestickData, ISeriesApi, SeriesMarker, Time } from 'lightweight-charts'
import type { IndicatorHandle } from './chart'

export type CandleSignalFlags = {
  rawBullishEngulfing: boolean
  rawBearishEngulfing: boolean
  bullishEngulfing: boolean
  bearishEngulfing: boolean
  longUpperShadow: boolean
  longLowerShadow: boolean
  shadowReady: boolean
}

const SHADOW_PERIOD = 150

export function candleSignalMarkers(flags: CandleSignalFlags) {
  return {
    below: [flags.bullishEngulfing && '⏫', flags.longLowerShadow && '👆']
      .filter(Boolean)
      .join(' '),
    above: [flags.bearishEngulfing && '⏬', flags.longUpperShadow && '👇']
      .filter(Boolean)
      .join(' '),
  }
}

/** Compute the same signals used by the standalone marker indicator. */
export function calculateCandleSignalFlags(bars: CandlestickData<Time>[]): CandleSignalFlags[] {
  const signals: CandleSignalFlags[] = []
  const bodies = bars.map((bar) => Math.abs(bar.close - bar.open))
  let recentDown = -1
  let recentUp = -1
  let bullishCount = 0
  let bearishCount = 0
  let bodySum = 0

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i]
    if (bar.close <= bar.open) recentDown = i
    if (bar.close >= bar.open) recentUp = i
    const down = bars[recentDown]
    const up = bars[recentUp]
    const bullish = !!down && bar.high > down.high && bar.close > Math.max(down.open, down.close)
    const bearish = !!up && bar.low < up.low && bar.close < Math.min(up.open, up.close)
    bullishCount = bullish ? bullishCount + 1 : 0
    bearishCount = bearish ? bearishCount + 1 : 0
    const firstBull = bullish && bullishCount <= 2
    const firstBear = bearish && bearishCount <= 1
    bodySum += bodies[i]
    if (i >= SHADOW_PERIOD) bodySum -= bodies[i - SHADOW_PERIOD]
    const average = i >= SHADOW_PERIOD - 1 ? bodySum / SHADOW_PERIOD : null
    const upper = bar.high - (bar.close > bar.open ? bar.close : bar.open)
    const lower = (bar.close > bar.open ? bar.open : bar.close) - bar.low
    const longUpper = average !== null && upper > 2 * average
    const longLower = average !== null && lower > 2 * average
    signals.push({
      rawBullishEngulfing: bullish,
      rawBearishEngulfing: bearish,
      bullishEngulfing: firstBull,
      bearishEngulfing: firstBear,
      longUpperShadow: longUpper,
      longLowerShadow: longLower,
      shadowReady: average !== null,
    })
  }
  return signals
}

/** Detect engulfing and long-shadow markers independently of segment pivots. */
export function calculateCandleSignals(bars: CandlestickData<Time>[]): SeriesMarker<Time>[] {
  const markers: SeriesMarker<Time>[] = []
  const signals = calculateCandleSignalFlags(bars)
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i]
    const { below, above } = candleSignalMarkers(signals[i])
    if (below)
      markers.push({
        time: bar.time,
        position: 'atPriceBottom',
        price: bar.low * 0.999,
        shape: 'circle',
        size: 0,
        color: '#00c6d1',
        text: below,
      })
    if (above)
      markers.push({
        time: bar.time,
        position: 'atPriceTop',
        price: bar.high * 1.001,
        shape: 'circle',
        size: 0,
        color: '#ffd000',
        text: above,
      })
  }
  return markers
}

/** Attach candle markers and keep them synchronized with the source series. */
export function applyCandleSignalsIndicator(source: ISeriesApi<'Candlestick'>): IndicatorHandle {
  const markers = createSeriesMarkers(source, [])
  const update = () =>
    markers.setMarkers(calculateCandleSignals(source.data().filter((bar) => 'close' in bar)))
  source.subscribeDataChanged(update)
  update()
  return {
    dispose: () => {
      source.unsubscribeDataChanged(update)
      markers.detach()
    },
  }
}
