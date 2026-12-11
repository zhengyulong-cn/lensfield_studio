import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeCandles } from '../src/components/chart-workspace/market.ts'

const candle = (time, close) => ({ time, open: close, high: close, low: close, close })

test('live data replaces the matching candle or its in-progress bucket', () => {
  const history = [candle(1, 10), candle(2, 11), candle(3, 12)]
  assert.deepEqual(
    mergeCandles(history, { candle: candle(3, 15), bucketStart: null }).map((c) => c.close),
    [10, 11, 15],
  )
  assert.deepEqual(
    mergeCandles(history, { candle: candle(4, 16), bucketStart: 2 }).map((c) => c.time),
    [1, 4],
  )
  assert.deepEqual(mergeCandles(history, { candle: candle(2, 99), bucketStart: null }), history)
  assert.deepEqual(
    history.map((c) => c.close),
    [10, 11, 12],
  )
})

test('history accepts standard lightweight-charts time values and is sorted', () => {
  const history = [candle('2025-01-02', 2), candle({ year: 2025, month: 1, day: 1 }, 1)]
  assert.deepEqual(
    mergeCandles(history, null).map((c) => c.close),
    [1, 2],
  )
})
