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
  [1, 'bull', 99, 'down', 'signal', false],
  [1, 'bear', 100, 'up', 'signal', true],
  [1, 'bear', 101, 'up', 'signal', true],
  [1, 'bull', 100, 'up', 'continuing', true],
  [-1, 'bull', 101, 'up', 'continuing', false],
  [-1, 'bear', 101, 'up', 'signal', false],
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
  bars.push(bar(80, 101, 101, 100, 100), bar(81, 100, 102, 100, 102))
  const pivots = [pivot(-1, 30, 80), pivot(1, 40, 100), pivot(-1, 50, 90), pivot(1, 60, 120)]
  const result = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.type, 'signal')
  assert.equal(result.insufficientData, false)
  assert.equal(result.structure?.index, 81)
  assert.equal(result.structure?.pattern, 1)
})

test('a near potential reversal keeps the old line while evaluating the signal candle', () => {
  const bars = Array.from({ length: 80 }, (_, i) => bar(i, 100, 100, 100, 100))
  bars.push(bar(80, 101, 101, 100, 100), bar(81, 100, 102, 100, 102))
  const pivots = [pivot(1, 30, 110), pivot(-1, 40, 80), pivot(1, 50, 130), pivot(-1, 79, 90)]
  const result = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.type, 'signal')
  assert.equal(result.direction, 'down')
  assert.equal(result.segment.to, pivots[3])
  assert.equal(result.structure?.index, 81)
  assert.equal(result.structure?.pattern, 1)
})
