import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateDevelopingSegment } from '../src/components/chart-workspace/chart/indicators/segment/segment.ts'

function candles(count, lastClose) {
  return Array.from({ length: count }, (_, index) => ({
    time: index + 1,
    open: 100,
    high: 120,
    low: 80,
    close: index === count - 1 ? lastClose : 100,
  }))
}
function pivot(kind, index, price) {
  return { kind, index, price, upper: null, lower: null }
}
const up = [pivot(-1, 2, 90), pivot(1, 5, 110)]
const down = [pivot(1, 2, 110), pivot(-1, 5, 90)]

test('continuation extends the last leg from its starting pivot to the current close', () => {
  for (const [pivots, close] of [
    [up, 115],
    [down, 85],
  ]) {
    const result = calculateDevelopingSegment(candles(8, close), pivots)
    assert.equal(result.from.index, 2)
    assert.deepEqual(result.to, { index: 7, price: close })
    assert.equal(result.replacesLastSegment, true)
  }
})

test('a reversal before the minimum distance keeps the original leg provisional', () => {
  for (const [pivots, close] of [
    [up, 85],
    [up, 100],
    [down, 115],
    [down, 100],
  ]) {
    const result = calculateDevelopingSegment(candles(8, close), pivots)
    assert.equal(result.from, pivots[0])
    assert.equal(result.to, pivots[1])
    assert.equal(result.replacesLastSegment, true)
  }
})

test('a reversal at minimum distance plus one starts from the last pivot', () => {
  for (const [pivots, close] of [
    [up, 85],
    [up, 100],
    [down, 115],
    [down, 100],
  ]) {
    const result = calculateDevelopingSegment(candles(10, close), pivots)
    assert.equal(result.from, pivots[1])
    assert.deepEqual(result.to, { index: 9, price: close })
    assert.equal(result.replacesLastSegment, false)
  }
})

test('price equal to the last pivot or an incomplete previous leg produces no provisional leg', () => {
  assert.equal(calculateDevelopingSegment(candles(9, 110), up), null)
  assert.equal(calculateDevelopingSegment(candles(9, 90), down), null)
  assert.equal(calculateDevelopingSegment(candles(9, 115), [up[1]]), null)
  assert.equal(calculateDevelopingSegment(candles(6, 115), up), null)
})
