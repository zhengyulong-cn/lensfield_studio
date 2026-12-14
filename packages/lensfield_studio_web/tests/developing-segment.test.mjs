import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateDevelopingSegment } from '../src/components/chart-workspace/chart/indicators/segment/segment.ts'

const bar = (high, low, close) => ({ high, low, close, open: close })

// Mirror the prices around 100 so each case exercises both last-leg directions.
function fixture(lastKind, tail) {
  const reflect = (value) => (lastKind === -1 ? value : 200 - value)
  const bars = [
    ...Array.from({ length: 10 }, () => bar(110, 100, 100)),
    bar(99, 90, 98),
    ...tail,
  ].map(({ high, low, close }, time) => ({
    time,
    open: reflect(close),
    close: reflect(close),
    high: reflect(lastKind === -1 ? high : low),
    low: reflect(lastKind === -1 ? low : high),
  }))
  const pivots = [
    { kind: -lastKind, index: 4, price: reflect(110) },
    { kind: lastKind, index: 10, price: reflect(90) },
  ]
  return { bars, pivots, reflect }
}

const quiet = bar(96, 92, 94)
for (const lastKind of [-1, 1]) {
  const leg = lastKind === -1 ? 'H → L' : 'L → H'
  test(leg + ' without a cross extends to the extreme, not the current close', () => {
    const { bars, pivots, reflect } = fixture(lastKind, [
      quiet,
      quiet,
      quiet,
      bar(96, 87, 93),
      quiet,
    ])
    const result = calculateDevelopingSegment(bars, pivots)
    assert.equal(result.from, pivots[0])
    assert.deepEqual(result.to, { index: 14, price: reflect(87) })
    assert.equal(result.replacesLastSegment, true)
    assert.equal(result.insufficientDistance, false)
  })

  for (const distance of [1, 2, 3, 4]) {
    test(leg + ' uses actual endpoint distance ' + distance + ' even after later candles', () => {
      const tail = Array(6).fill(quiet)
      tail[distance - 1] = bar(106, 94, 95)
      const { bars, pivots, reflect } = fixture(lastKind, tail)
      const result = calculateDevelopingSegment(bars, pivots)
      assert.equal(result.insufficientDistance, distance < 4)
      if (distance < 4) {
        assert.equal(result.from, pivots[0])
        assert.equal(result.to, pivots[1])
        assert.equal(result.replacesLastSegment, true)
      } else {
        assert.equal(result.from, pivots[1])
        assert.deepEqual(result.to, { index: 14, price: reflect(106) })
        assert.equal(result.replacesLastSegment, false)
      }
    })
  }

  for (const order of ['before', 'after']) {
    test(
      leg + ' keeps the confirmed start when a new extreme occurs ' + order + ' the EMA cross',
      () => {
        const wick = bar(106, 94, 95)
        const extension = bar(94, 82, 85)
        const tail = order === 'before' ? [extension, wick] : [wick, extension]
        const { bars, pivots, reflect } = fixture(lastKind, [quiet, quiet, quiet, ...tail])
        const result = calculateDevelopingSegment(bars, pivots)
        assert.equal(result.from, pivots[1])
        assert.deepEqual(result.to, { index: order === 'before' ? 15 : 14, price: reflect(106) })
      },
    )
  }

  test(leg + ' keeps the earliest tied extreme and only considers crosses after the pivot', () => {
    const { bars, pivots } = fixture(lastKind, [quiet, quiet, quiet, bar(96, 90, 94)])
    if (lastKind === -1) bars[10].high = 101
    else bars[10].low = 99
    const result = calculateDevelopingSegment(bars, pivots)
    assert.equal(result.from, pivots[0])
    assert.equal(result.to, pivots[1])
  })

  test(leg + ' touching EMA20 does not count as crossing', () => {
    const { bars, pivots } = fixture(lastKind, [])
    for (let i = 10; i <= 14; i++) {
      bars[i] = { time: i, ...bar(100, 100, 100) }
    }
    if (lastKind === -1) bars[10].low = 90
    else bars[10].high = 110
    assert.equal(calculateDevelopingSegment(bars, pivots).from, pivots[0])
  })
}

test('incomplete or invalid confirmed endpoints cannot anchor a developing leg', () => {
  const { bars, pivots } = fixture(-1, [])
  assert.equal(calculateDevelopingSegment(bars, pivots), null)
  bars.push(quiet)
  assert.equal(calculateDevelopingSegment(bars, [pivots[1]]), null)
  assert.equal(calculateDevelopingSegment(bars, pivots.toReversed()), null)
  assert.equal(calculateDevelopingSegment(bars, [pivots[0], pivots[0]]), null)
})
