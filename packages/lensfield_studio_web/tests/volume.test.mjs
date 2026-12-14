import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calculateVolume,
  classifyVolume,
  applyVolumeIndicator,
} from '../src/components/chart-workspace/chart/indicators/volume.ts'
import { normalizeKline } from '../src/features/chart-data/kline.ts'

const candle = (time, open, close, volume) => ({
  time,
  open,
  close,
  high: Math.max(open, close),
  low: Math.min(open, close),
  customValues: { volume },
})

test('historical and live API rows preserve volume and open interest independently', () => {
  const row = {
    date_time: '2026-01-01T00:00:00Z',
    open: '10',
    high: '12',
    low: '9',
    close: '11',
    volume: '123.50',
    hold: '12345.00',
  }
  assert.equal(normalizeKline(row).volume, 123.5)
  assert.equal(normalizeKline(row).hold, 12345)
  assert.equal(normalizeKline({ ...row, hold: 0 }).hold, 0)
  assert.equal(normalizeKline({ ...row, volume: 0 }).volume, 0)
  for (const volume of [null, undefined, '', '  ', '-1', 'not-a-number']) {
    assert.equal(normalizeKline({ ...row, volume }).volume, undefined)
    assert.equal(normalizeKline({ ...row, hold: volume }).hold, undefined)
    assert.equal(normalizeKline({ ...row, hold: volume }).volume, 123.5)
  }
})

test('volume bars retain time and follow the candlestick direction, skipping missing data', () => {
  const bars = [
    candle(1, 10, 12, 100),
    candle(2, 12, 10, 80),
    candle(3, 10, 10, 0),
    candle(4, 10, 10, undefined),
  ]
  const volumes = calculateVolume(bars)
  assert.deepEqual(
    volumes.map(({ time, value }) => [time, value]),
    [
      [1, 100],
      [2, 80],
      [3, 0],
    ],
  )
  assert.notEqual(volumes[0].color, volumes[1].color)
  assert.equal(volumes[2].color, volumes[0].color)
})

test('80-bar average marks high and extreme volume with extreme taking precedence', () => {
  const history = Array.from({ length: 79 }, (_, i) => candle(i, 10, 11, 100))
  assert.match(calculateVolume(history).at(-1).color, /^rgba/)
  const high = calculateVolume([...history, candle(79, 11, 10, 150)]).at(-1)
  assert.equal(high.color, '#eab308')
  const extreme = calculateVolume([...history, candle(79, 10, 11, 500)]).at(-1)
  assert.equal(extreme.color, '#ff5400')
  const repeated = calculateVolume([...history, candle(79, 10, 11, 200), candle(80, 10, 11, 200)])
  assert.equal(repeated.at(-1).color, '#eab308')
})

test('volume classification stays aligned with the signal bar, including insufficient data', () => {
  const history = Array.from({ length: 79 }, (_, i) => candle(i, 10, 11, 100))
  const bars = [
    ...history,
    candle(79, 10, 11, 150),
    candle(80, 10, 11, 500),
    candle(81, 10, 11, 100),
  ]
  const levels = classifyVolume(bars)
  assert.equal(levels[78], 'unavailable')
  assert.equal(levels[79], 'high')
  assert.equal(levels[80], 'extreme')
  assert.equal(levels[81], 'normal')
  assert.equal(classifyVolume([...history, candle(79, 10, 11, undefined)])[79], 'unavailable')
})

test('the previous volume is compared with the current threshold, including the equality boundary', () => {
  const history = Array.from({ length: 78 }, (_, i) => candle(i, 10, 11, 98))
  // (78 * 98 + 120 + 236) / 80 * 1.2 = 120: equal previous volume is neither < nor >.
  const result = calculateVolume([...history, candle(78, 10, 11, 120), candle(79, 10, 11, 236)])
  assert.equal(result.at(-1).color, 'rgba(224, 90, 90, 0.5)')
})

test('a missing volume disables classification until 80 complete consecutive bars are available', () => {
  const bars = Array.from({ length: 160 }, (_, i) => candle(i, 10, 11, 100))
  bars[20] = candle(20, 10, 11, undefined)
  bars[99] = candle(99, 10, 11, 500)
  bars[100] = candle(100, 10, 11, 500)
  const points = calculateVolume(bars)
  assert.equal(points.find((point) => point.time === 99).color, 'rgba(224, 90, 90, 0.5)')
  assert.equal(points.find((point) => point.time === 100).color, '#ff5400')
})

test('indicator uses a separate overlay scale, updates from the current candles and cleans up', () => {
  let data = [candle(1, 10, 12, 100)]
  let listener
  const calls = { values: [], scale: null, options: null, removed: null }
  const series = {
    setData: (values) => calls.values.push(values),
    priceScale: () => ({
      applyOptions: (options) => {
        calls.scale = options
      },
    }),
  }
  const chart = {
    addSeries: (_type, options, pane) => {
      calls.options = { ...options, pane }
      return series
    },
    removeSeries: (item) => {
      calls.removed = item
    },
  }
  const source = {
    data: () => data,
    subscribeDataChanged: (fn) => {
      listener = fn
    },
    unsubscribeDataChanged: (fn) => {
      assert.equal(fn, listener)
      listener = undefined
    },
  }
  const handle = applyVolumeIndicator(chart, source)
  assert.equal(calls.options.priceScaleId, 'volume')
  assert.equal(calls.options.pane, 0)
  assert.deepEqual(calls.scale.scaleMargins, { top: 0.8, bottom: 0 })
  data = [...data, candle(2, 12, 10, 80)]
  listener()
  assert.equal(calls.values.at(-1).length, 2)
  data = data.slice(0, 1)
  listener()
  assert.equal(calls.values.at(-1).length, 1)
  handle.dispose()
  assert.equal(listener, undefined)
  assert.equal(calls.removed, series)
})
