import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calculateAdx,
  calculateAdxState,
  applyAdxIndicator,
} from '../src/components/chart-workspace/chart/indicators/adx.ts'

const bar = (time, high, low, close) => ({ time, open: close, high, low, close })
const state = (...values) => calculateAdxState(values.map((value, time) => ({ time, value })))

test('ADX states retain direction through mixed and flat bars and update across 20', () => {
  assert.equal(state(30, 29, 28), '高位收敛')
  assert.equal(state(30, 29, 28, 19), '低位收敛')
  assert.equal(state(30, 29, 28, 19, 20, 19), '低位收敛')
  assert.equal(state(30, 29, 28, 19, 20, 19, 19, 20), '低位发散')
  assert.equal(state(30, 29, 28, 19, 20, 19, 19, 21), '高位发散')
  assert.equal(state(18, 19, 20), '低位发散')
  assert.equal(state(18, 19, 20, 21, 21, 21), '高位发散')
})

test('ADX equalities count as monotonic except when all three are equal', () => {
  for (const values of [
    [22, 22, 21],
    [22, 21, 21],
    [22, 21, 20],
  ])
    assert.match(state(...values), /收敛/)
  for (const values of [
    [18, 18, 19],
    [18, 19, 19],
    [18, 19, 20],
  ])
    assert.match(state(...values), /发散/)
  assert.equal(state(20, 20, 20), null)
  assert.equal(state(20, 19, 18, 18, 18), '低位收敛')
})

test('ADX below 15 resets immediately and returning to 15 or above starts divergence', () => {
  assert.equal(state(30, 29, 28, 14), '超低位沉寂')
  assert.equal(state(30, 29, 28, 14, 15), '低位发散')
  assert.equal(state(30, 29, 28, 14, 21), '高位发散')
  assert.equal(state(14), '超低位沉寂')
  assert.equal(state(20), null)
  assert.equal(state(), null)
})

test('EMA-based ADX uses TR, strict DM comparisons and EMA smoothing', () => {
  const bars = [bar(1, 10, 8, 9), bar(2, 12, 9, 11), bar(3, 12, 7, 8)]
  const result = calculateAdx(bars, 2)
  assert.deepEqual(
    result.map((p) => p.time),
    [2, 3],
  )
  assert.equal(result[0].value, 100)
  assert.ok(Math.abs(result[1].value - 500 / 9) < 1e-10)
  // Equal directional movements produce neither +DM nor -DM.
  const tie = calculateAdx([bar(1, 10, 8, 9), bar(2, 11, 7, 9)], 20)
  assert.equal(tie[0].value, 0)
  assert.deepEqual(calculateAdx([bar(1, 9, 9, 9), bar(2, 9, 9, 9)]), [{ time: 2, value: 0 }])
  assert.deepEqual(calculateAdx([bars[0]]), [])
  assert.throws(() => calculateAdx(bars, 0), RangeError)
})

test('ADX pane updates on live data and playback changes and detaches cleanly', () => {
  let bars = [bar(1, 10, 8, 9), bar(2, 12, 9, 11)]
  let listener
  const values = []
  const lines = []
  let removed
  let options
  const series = {
    setData: (data) => values.push(data),
    createPriceLine: (line) => lines.push(line),
    attachPrimitive: (primitive) => {
      series.primitive = primitive
    },
    detachPrimitive: (primitive) => {
      assert.equal(primitive, series.primitive)
      series.primitive = undefined
    },
  }
  const chart = {
    addSeries: (_type, settings, pane) => {
      options = { ...settings, pane }
      return series
    },
    removeSeries: (s) => {
      removed = s
    },
  }
  const source = {
    data: () => bars,
    subscribeDataChanged: (fn) => {
      listener = fn
    },
    unsubscribeDataChanged: (fn) => {
      assert.equal(fn, listener)
      listener = undefined
    },
  }
  const handle = applyAdxIndicator(chart, source, 2)
  assert.equal(options.pane, 2)
  assert.equal(options.lastValueVisible, false)
  assert.ok(lines.every((line) => line.axisLabelVisible === false))
  assert.deepEqual(
    lines.map((line) => line.price),
    [20, 20, 15],
  )
  assert.deepEqual(values.at(-1), calculateAdx(bars))
  bars = [...bars, bar(3, 12, 7, 8)]
  listener()
  assert.deepEqual(values.at(-1), calculateAdx(bars))
  bars = Array.from({ length: 12 }, (_, index) => bar(index + 1, 10, 8, 9))
  listener()
  assert.equal(calculateAdxState(calculateAdx(bars)), '超低位沉寂')
  bars = bars.slice(0, 2)
  listener()
  assert.deepEqual(values.at(-1), calculateAdx(bars))
  const range = options.autoscaleInfoProvider(() => ({
    priceRange: { minValue: 70, maxValue: 80 },
  }))
  assert.deepEqual(range.priceRange, { minValue: 15, maxValue: 80 })
  handle.dispose()
  assert.equal(listener, undefined)
  assert.equal(removed, series)
})
