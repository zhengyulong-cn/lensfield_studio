import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  formatCandleTime,
  selectCandleHistory,
} from '../src/components/chart-workspace/scanner/candle-history.ts'

const flag = (values = {}) => ({
  rawBullishEngulfing: false,
  rawBearishEngulfing: false,
  bullishEngulfing: false,
  bearishEngulfing: false,
  longUpperShadow: false,
  longLowerShadow: false,
  shadowReady: true,
  ...values,
})
const bars = Array.from({ length: 6 }, (_, i) => ({ time: 1704067200 + i * 300 }))
const flags = [
  flag({ longUpperShadow: true }),
  flag({ rawBullishEngulfing: true, bullishEngulfing: true }),
  flag({ rawBearishEngulfing: true, bearishEngulfing: true }),
  flag({ longLowerShadow: true }),
  flag({ longUpperShadow: true }),
  flag({ rawBearishEngulfing: true, bearishEngulfing: true }),
]
const volumes = ['normal', 'normal', 'high', 'extreme', 'unavailable', 'normal']

test('returns the latest three signal candles in descending time order', () => {
  const items = selectCandleHistory(bars, flags, volumes)
  assert.deepEqual(
    items.map((item) => item.markers),
    [['⏬'], ['👇'], ['👆']],
  )
  assert.deepEqual(
    items.map((item) => item.volume),
    ['normal', 'unavailable', 'extreme'],
  )
  assert.deepEqual(
    items.map((item) => item.time),
    [bars[5].time, bars[4].time, bars[3].time],
  )
})

test('returns available signals when there are fewer than three', () => {
  const result = selectCandleHistory(bars.slice(0, 2), [flags[0], flag()], volumes)
  assert.equal(result.length, 1)
})

test('keeps both directions when a candle contains conflicting patterns', () => {
  const result = selectCandleHistory(
    bars.slice(0, 1),
    [
      flag({
        rawBullishEngulfing: true,
        bullishEngulfing: true,
        longUpperShadow: true,
      }),
    ],
    volumes,
  )
  assert.deepEqual(result[0].markers, ['⏫', '👇'])
})

test('skips consecutive engulfing signals suppressed by chart markers', () => {
  const result = selectCandleHistory(
    bars.slice(0, 3),
    [
      flag({ rawBearishEngulfing: true, bearishEngulfing: true }),
      flag({ rawBearishEngulfing: true }),
      flag({ rawBullishEngulfing: true }),
    ],
    volumes,
  )
  assert.equal(result.length, 1)
  assert.equal(result[0].time, bars[0].time)
  assert.deepEqual(result[0].markers, ['⏬'])
})

test('formats Unix close time in Beijing time', () => {
  assert.match(formatCandleTime(1704067200), /2024\/01\/01 08:00/)
})
