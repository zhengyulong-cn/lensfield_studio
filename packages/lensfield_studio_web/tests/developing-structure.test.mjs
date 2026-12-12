import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateCandleSignalFlags } from '../src/components/chart-workspace/chart/indicators/candle-signals.ts'
import { calculateDevelopingStructure } from '../src/components/chart-workspace/chart/indicators/segment/developing-structure.ts'

const bar = (time, open, high, low, close) => ({ time, open, high, low, close })
const pivot = (kind, index, price) => ({ kind, index, price, lower: price - 1, upper: price + 1 })
function fixture(lastKind, signalKind, edge) {
  const bars = Array.from({ length: 6 }, (_, i) => bar(i, 100, 101, 99, 100))
  if (signalKind === 'bull') {
    bars.push(bar(6, edge + 1, edge + 1, edge, edge))
    bars.push(bar(7, edge, edge + 2, edge, edge + 2))
  } else {
    bars.push(bar(6, edge, edge + 1, edge, edge + 1))
    bars.push(bar(7, edge, edge, edge - 2, edge - 2))
  }
  return { bars, pivots: [pivot(-lastKind, 2, lastKind === 1 ? 80 : 120), pivot(lastKind, 3, 100)] }
}

for (const [lastKind, signal, edge, direction, type, replaces] of [
  [1, 'bear', 99, 'down', 'continuing', false],
  [1, 'bull', 99, 'up', 'continuing', true],
  [1, 'bear', 100, 'up', 'signal', true],
  [1, 'bear', 101, 'up', 'signal', true],
  [1, 'bull', 100, 'up', 'continuing', true],
  [-1, 'bull', 101, 'up', 'continuing', false],
  [-1, 'bear', 101, 'down', 'continuing', true],
  [-1, 'bull', 100, 'down', 'signal', true],
  [-1, 'bull', 99, 'down', 'signal', true],
  [-1, 'bear', 100, 'down', 'continuing', true],
]) {
  test(`last ${lastKind}, ${signal} at ${edge}: ${direction} ${type}`, () => {
    const { bars, pivots } = fixture(lastKind, signal, edge)
    const result = calculateDevelopingStructure(bars, pivots)
    assert.equal(result.type, type)
    assert.equal(result.direction, direction)
    assert.equal(result.segment.replacesLastSegment, replaces)
    assert.equal(result.segment.from.index, replaces ? 2 : 3)
    assert.deepEqual(result.segment.to, {
      index: 7,
      price: direction === 'up' ? bars[7].high : bars[7].low,
    })
    if (type === 'signal') assert.equal(result.insufficientData, true)
  })
}

for (const lastKind of [1, -1]) {
  for (const signalKind of ['bull', 'bear']) {
    for (const distance of [1, 2, 3]) {
      test(`last ${lastKind}, ${signalKind} at distance ${distance} keeps the original segment`, () => {
        const { bars, pivots } = fixture(lastKind, signalKind, 99)
        pivots[1].index = 7 - distance
        const result = calculateDevelopingStructure(bars, pivots)
        assert.equal(
          result.type,
          (lastKind === 1 ? signalKind === 'bear' : signalKind === 'bull')
            ? 'signal'
            : 'continuing',
        )
        assert.equal(result.direction, lastKind === 1 ? 'up' : 'down')
        assert.equal(result.segment.from, pivots[0])
        assert.equal(result.segment.to, pivots[1])
        assert.equal(result.segment.replacesLastSegment, true)
      })
    }
  }
}

test('a near signal remains too close even after later candles arrive', () => {
  const { bars, pivots } = fixture(1, 'bear', 99)
  pivots[1].index = 5
  bars.push(bar(8, 97, 97, 97, 97), bar(9, 97, 97, 97, 97))
  assert.equal(calculateDevelopingStructure(bars, pivots).segment.to, pivots[1])
})

test('keeps the latest signal when subsequent bars have no pattern', () => {
  const { bars, pivots } = fixture(1, 'bear', 99)
  bars.push(bar(8, 97, 97, 97, 97))
  const result = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.segment.to.index, 7)
})

test('ignores signals at or before the last endpoint', () => {
  const { bars, pivots } = fixture(1, 'bear', 99)
  pivots[1].index = 7
  bars.push(bar(8, 97, 97, 97, 97))
  assert.equal(calculateDevelopingStructure(bars, pivots).type, 'unavailable')
})

test('shadows use 150 bodies', () => {
  const bars = Array.from({ length: 149 }, (_, i) => bar(i, 100, 100, 100, 100))
  const shadow = bar(149, 100, 103, 97, 100)
  assert.equal(
    calculateCandleSignalFlags([...bars.slice(0, 148), shadow]).at(-1).shadowReady,
    false,
  )
  const flags = calculateCandleSignalFlags([...bars, shadow]).at(-1)
  assert.equal(flags.longUpperShadow, true)
  assert.equal(flags.longLowerShadow, true)
  const pivots = [pivot(-1, 140, 90), pivot(1, 145, 110)]
  assert.equal(calculateDevelopingStructure([...bars, shadow], pivots).type, 'conflict')
})

test('continuous raw engulfing remains available after marker filtering', () => {
  const bars = [
    bar(0, 100, 100, 99, 99),
    bar(1, 99, 102, 99, 102),
    bar(2, 102, 103, 102, 103),
    bar(3, 103, 104, 103, 104),
  ]
  const flags = calculateCandleSignalFlags(bars).at(-1)
  assert.equal(flags.rawBullishEngulfing, true)
  assert.equal(flags.bullishEngulfing, false)
})

test('potential reversal compares the signal candle with the two prior highs and lows', () => {
  const bars = Array.from({ length: 80 }, (_, i) => bar(i, 100, 100, 100, 100))
  bars.push(bar(80, 90, 90, 89, 89), bar(81, 89, 91, 89, 91))
  const pivots = [pivot(-1, 10, 70), pivot(1, 20, 100), pivot(-1, 30, 80), pivot(1, 40, 120), pivot(-1, 60, 90)]
  const result = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.type, 'signal')
  assert.equal(result.insufficientData, false)
  assert.equal(result.structure?.index, 81)
  assert.equal(result.structure?.pattern, 1)
})

test('continuation keeps the original endpoint when the signal extreme does not exceed it', () => {
  for (const [lastKind, signal, edge] of [
    [1, 'bull', 97],
    [1, 'bull', 98],
    [-1, 'bear', 103],
    [-1, 'bear', 102],
  ]) {
    const { bars, pivots } = fixture(lastKind, signal, edge)
    const result = calculateDevelopingStructure(bars, pivots)
    assert.equal(result.type, 'continuing')
    assert.equal(result.direction, lastKind === 1 ? 'up' : 'down')
    assert.equal(result.segment.from, pivots[0])
    assert.equal(result.segment.to, pivots[1])
    assert.equal(result.segment.replacesLastSegment, true)
  }
})

test('continuation matches structures at the actual start, excluding later endpoints', () => {
  const base = Array.from({ length: 10 }, (_, i) => bar(i, 100, 101, 99, 100))
  const upBars = [...base, bar(10, 110, 110, 109, 109), bar(11, 109, 111, 109, 111)]
  const upPivots = [
    pivot(-1, 1, 80),
    pivot(1, 2, 100),
    pivot(-1, 3, 90),
    pivot(1, 4, 120),
    pivot(-1, 5, 100),
    pivot(1, 6, 110),
  ]
  const up = calculateDevelopingStructure(upBars, upPivots)
  assert.equal(up.type, 'continuing')
  assert.equal(up.direction, 'up')
  assert.equal(up.segment.from, upPivots[4])
  assert.deepEqual(up.structure, { kind: -1, index: 5, price: 100, pattern: 1 })
  assert.equal(up.insufficientData, false)

  const downBars = [...base, bar(10, 91, 92, 91, 92), bar(11, 91, 91, 89, 89)]
  const downPivots = [
    pivot(1, 1, 140),
    pivot(-1, 2, 90),
    pivot(1, 3, 120),
    pivot(-1, 4, 80),
    pivot(1, 5, 100),
    pivot(-1, 6, 90),
  ]
  const down = calculateDevelopingStructure(downBars, downPivots)
  assert.equal(down.type, 'continuing')
  assert.equal(down.direction, 'down')
  assert.equal(down.segment.from, downPivots[4])
  assert.deepEqual(down.structure, { kind: 1, index: 5, price: 100, pattern: 1 })
  assert.equal(down.insufficientData, false)
})

test('a new opposite continuation evaluates the last pivot as its starting point', () => {
  const base = Array.from({ length: 10 }, (_, i) => bar(i, 100, 101, 99, 100))
  const bars = [...base, bar(10, 109, 110, 109, 110), bar(11, 109, 109, 107, 107)]
  const pivots = [
    pivot(1, 1, 140),
    pivot(-1, 2, 100),
    pivot(1, 3, 120),
    pivot(-1, 4, 90),
    pivot(1, 5, 110),
    pivot(-1, 6, 80),
    pivot(1, 7, 100),
  ]
  const result = calculateDevelopingStructure(bars, pivots)
  // The bearish candle must stay below the final H.
  bars[10] = bar(10, 99, 100, 99, 100)
  bars[11] = bar(11, 99, 99, 97, 97)
  const continuation = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.type, 'signal')
  assert.equal(continuation.type, 'continuing')
  assert.equal(continuation.segment.from, pivots[6])
  assert.deepEqual(continuation.structure, { kind: 1, index: 7, price: 100, pattern: 1 })
})

test('continuation reports missing history and can identify triple rejection without opposite zones', () => {
  const { bars, pivots } = fixture(1, 'bull', 99)
  assert.equal(calculateDevelopingStructure(bars, pivots).insufficientData, true)
  const same = [pivot(-1, 0, 80), pivot(-1, 1, 81), pivot(-1, 2, 82)]
  const result = calculateDevelopingStructure(bars, [...same, pivots[1]])
  assert.equal(result.type, 'continuing')
  assert.equal(result.structure?.pattern, 7)
  assert.equal(result.insufficientData, false)
})

test('long lower and upper shadows follow the same continuation rules as engulfing signals', () => {
  const history = Array.from({ length: 149 }, (_, index) => bar(index, 100, 101, 100, 101))
  const upPivots = [pivot(-1, 130, 80), pivot(1, 140, 100)]
  const up = calculateDevelopingStructure([...history, bar(149, 100, 101, 95, 100)], upPivots)
  assert.equal(up.type, 'continuing')
  assert.equal(up.direction, 'up')
  assert.deepEqual(up.segment.to, { index: 149, price: 101 })
  const downPivots = [pivot(1, 130, 120), pivot(-1, 140, 100)]
  const down = calculateDevelopingStructure([...history, bar(149, 100, 105, 100, 100)], downPivots)
  assert.equal(down.type, 'continuing')
  assert.equal(down.direction, 'down')
  assert.equal(down.segment.to, downPivots[1])
})

test('a near potential reversal keeps the old line while evaluating the signal candle', () => {
  const bars = Array.from({ length: 80 }, (_, i) => bar(i, 100, 100, 100, 100))
  bars.push(bar(80, 101, 101, 100, 100), bar(81, 100, 102, 100, 102))
  const pivots = [pivot(-1, 20, 70), pivot(1, 30, 110), pivot(-1, 40, 80), pivot(1, 50, 130), pivot(-1, 79, 90)]
  const result = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.type, 'signal')
  assert.equal(result.direction, 'down')
  assert.equal(result.segment.to, pivots[4])
  assert.equal(result.structure?.index, 81)
  assert.equal(result.structure?.pattern, 1)
})

test('potential reversal replaces the previous endpoint instead of counting it twice', () => {
  for (const kind of [-1, 1]) {
    const bars = Array.from({ length: 80 }, (_, i) => bar(i, 100, 100, 100, 100))
    if (kind === -1) bars.push(bar(80, 91, 91, 90, 90), bar(81, 90, 92, 90, 92))
    else bars.push(bar(80, 109, 110, 109, 110), bar(81, 110, 110, 108, 108))
    const reflect = (price) => kind === -1 ? price : 200 - price
    const pivots = [
      pivot(kind, 10, reflect(80)), pivot(-kind, 20, reflect(100)),
      pivot(kind, 30, reflect(100)), pivot(-kind, 40, reflect(120)),
      pivot(kind, 79, reflect(70)),
    ]
    const result = calculateDevelopingStructure(bars, pivots)
    assert.equal(result.type, 'signal')
    assert.equal(result.direction, kind === -1 ? 'down' : 'up')
    assert.equal(result.segment.to, pivots.at(-1))
    assert.equal(result.insufficientData, false)
    assert.equal(result.structure, null)
  }
})
