import type { CandlestickData, SeriesMarker, Time } from 'lightweight-charts'

/** Detect engulfing and long-shadow signals independently of segment pivots. */
export function calculateCandleSignals(bars: CandlestickData<Time>[]): SeriesMarker<Time>[] {
  const markers: SeriesMarker<Time>[] = []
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
    if (i >= 320) bodySum -= bodies[i - 320]
    const average = i >= 319 ? bodySum / 320 : null
    const upper = bar.high - (bar.close > bar.open ? bar.close : bar.open)
    const lower = (bar.close > bar.open ? bar.open : bar.close) - bar.low
    const longUpper = average !== null && upper > 2 * average
    const longLower = average !== null && lower > 2 * average
    const below = [firstBull && '⏫', longLower && '👆'].filter(Boolean).join(' ')
    const above = [firstBear && '⏬', longUpper && '👇'].filter(Boolean).join(' ')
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
