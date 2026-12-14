import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateCandleSignalFlags } from '../src/components/chart-workspace/chart/indicators/candle-signals.ts'
import { calculateDevelopingStructure } from '../src/components/chart-workspace/chart/indicators/segment/developing-structure.ts'
import { calculateSegments } from '../src/components/chart-workspace/chart/indicators/segment/segment.ts'

const bar = (time, open, high, low, close) => ({ time, open, high, low, close })
const pivot = (kind, index, price) => ({ kind, index, price, lower: price - 1, upper: price + 1 })

function fixture(crossed, bullish) {
  const bars = Array.from({ length: 100 }, (_, i) => bar(i, 120, 120, 120, 120))
  bars.push(bar(100, 94, 94, 90, 91))
  for (let i = 101; i < 104; i++) bars.push(bar(i, 92, 94, 91, 92))
  // Only this wick can cross the EMA. Neither later engulfing candle is the extreme.
  bars.push(crossed ? bar(104, 94, 125, 92, 96) : bar(104, 92, 92, 85, 86))
  if (bullish) bars.push(bar(105, 96, 96, 94, 94), bar(106, 94, 98, 93, 98))
  else bars.push(bar(105, 94, 96, 94, 96), bar(106, 96, 96, 92, 92))
  const pivots = [
    pivot(1, 40, 160),
    pivot(-1, 50, 70),
    pivot(1, 60, 150),
    pivot(-1, 70, 80),
    pivot(1, 90, 140),
    pivot(-1, 100, 90),
  ]
  return { bars, pivots }
}

function mirror({ bars, pivots }) {
  return {
    bars: bars.map(({ time, open, high, low, close }) =>
      bar(time, 200 - open, 200 - low, 200 - high, 200 - close),
    ),
    pivots: pivots.map(({ kind, index, price }) => pivot(-kind, index, 200 - price)),
  }
}

for (const [crossed, bullish, direction, type] of [
  [true, true, 'up', 'continuing'],
  [true, false, 'up', 'signal'],
  [false, true, 'down', 'signal'],
  [false, false, 'down', 'continuing'],
]) {
  for (const mirrored of [false, true]) {
    const data = fixture(crossed, bullish)
    const { bars, pivots } = mirrored ? mirror(data) : data
    const expected = mirrored ? (direction === 'up' ? 'down' : 'up') : direction
    test((mirrored ? 'L → H' : 'H → L') + ' / ' + expected + ' / ' + type, () => {
      const result = calculateDevelopingStructure(bars, pivots)
      assert.equal(result.type, type)
      assert.equal(result.direction, expected)
      assert.equal(result.segment.replacesLastSegment, !crossed)
      assert.equal(result.segment.from, pivots.at(crossed ? -1 : -2))
      const price = crossed ? 125 : 85
      assert.deepEqual(result.segment.to, { index: 104, price: mirrored ? 200 - price : price })
      assert.equal(result.insufficientData, false)
    })
  }
}

test('a later extreme changes the leg even without another pattern', () => {
  const { bars, pivots } = fixture(false, true)
  assert.equal(calculateDevelopingStructure(bars, pivots).direction, 'down')
  bars.push(bar(107, 98, 125, 98, 98))
  const result = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.direction, 'up')
  assert.equal(result.type, 'continuing')
  assert.deepEqual(result.segment.to, { index: 107, price: 125 })
  assert.equal(result.structure, null)
})

test('ignores signals at or before the last pivot', () => {
  const { bars, pivots } = fixture(false, true)
  pivots.at(-1).index = 106
  bars.push(bar(107, 98, 98, 98, 98))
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
})

test('conflicting shapes preserve the original line only for insufficient endpoint distance', () => {
  const bars = Array.from({ length: 150 }, (_, i) => bar(i, 100, 100, 100, 100))
  const pivots = [pivot(-1, 140, 90), pivot(1, 145, 110)]
  bars[145] = bar(145, 100, 110, 100, 100)
  bars[149] = bar(149, 100, 103, 97, 100)
  assert.deepEqual(calculateDevelopingStructure(bars, pivots), {
    type: 'conflict',
    index: 149,
    segment: null,
  })
  bars[147] = bar(147, 100, 100, 95, 100)
  const result = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.type, 'conflict')
  assert.equal(result.segment.to, pivots[1])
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

test('continuation reads the actual confirmed start, ignoring endpoints after it', () => {
  for (const crossed of [true, false]) {
    const data = fixture(crossed, crossed)
    if (crossed) data.pivots[2] = pivot(1, 60, 130)
    else data.pivots[1] = pivot(-1, 50, 100)
    for (const { bars, pivots } of [data, mirror(data)]) {
      const result = calculateDevelopingStructure(bars, pivots)
      assert.equal(result.type, 'continuing')
      const { kind, index, price } = result.segment.from
      assert.deepEqual(result.structure, { kind, index, price, pattern: 1 })
    }
  }
})

test('potential reversals use the extreme zone and replace an extended pivot exactly once', () => {
  for (const crossed of [true, false]) {
    const data = fixture(crossed, !crossed)
    if (crossed) data.pivots[3] = pivot(-1, 70, 100)
    else data.pivots[2] = pivot(1, 60, 130)
    for (const { bars, pivots } of [data, mirror(data)]) {
      const before = structuredClone(pivots)
      const result = calculateDevelopingStructure(bars, pivots)
      assert.equal(result.type, 'signal')
      assert.deepEqual(result.structure, {
        kind: -result.segment.from.kind,
        index: 104,
        price: result.segment.to.price,
        pattern: 1,
      })
      assert.deepEqual(pivots, before)
    }
  }
})

test('the extreme candle body determines overlap, not the later engulfing candle', () => {
  const { bars, pivots } = fixture(false, true)
  pivots[2] = pivot(1, 60, 130)
  pivots[3] = pivot(-1, 70, 86)
  const result = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.structure?.pattern, 3)
  assert.equal(result.structure?.index, 104)
})

test('a short opposite leg keeps the original endpoint for both drawing and reversal structure', () => {
  const data = fixture(true, true)
  data.pivots[2] = pivot(1, 60, 130)
  data.bars[102] = bar(102, 93, 130, 92, 93)
  for (const { bars, pivots } of [data, mirror(data)]) {
    const result = calculateDevelopingStructure(bars, pivots)
    assert.equal(result.type, 'signal')
    assert.equal(result.segment.to, pivots.at(-1))
    assert.equal(result.structure?.index, 100)
    assert.equal(result.structure?.pattern, 1)
  }
})

test('three overlapping extreme zones suffice even when opposite zones are unavailable', () => {
  const { bars, pivots } = fixture(false, true)
  assert.equal(calculateDevelopingStructure(bars, pivots.slice(-2)).insufficientData, true)
  pivots[1] = pivot(-1, 50, 85)
  pivots[3] = pivot(-1, 70, 86)
  pivots[4].upper = null
  const result = calculateDevelopingStructure(bars, pivots)
  assert.equal(result.structure?.pattern, 7)
  assert.equal(result.insufficientData, false)
})

test('long shadows determine status independently of EMA direction', () => {
  const bars = Array.from({ length: 149 }, (_, i) => bar(i, 100, 101, 100, 101))
  bars[140] = bar(140, 100, 101, 90, 101)
  const pivots = [pivot(1, 130, 120), pivot(-1, 140, 90)]
  for (const [shadow, type] of [
    [bar(149, 102, 102, 96, 102), 'continuing'],
    [bar(149, 102, 107, 102, 102), 'signal'],
  ]) {
    const data = { bars: [...bars, shadow], pivots }
    for (const sample of [data, mirror(data)]) {
      const result = calculateDevelopingStructure(sample.bars, sample.pivots)
      assert.equal(result.type, type)
      assert.equal(result.segment.from, sample.pivots.at(-1))
    }
  }
})

test('replay retains the crossed leg when price overshoots the confirmed start', () => {
  const bars = []
  let price = 76
  for (const end of [96, 88, 108, 94, 114, 100, 120]) {
    const count = bars.length ? 10 : 80
    const step = (end - price) / count
    for (let i = 0; i < count; i++) {
      const close = i === count - 1 ? end : price + step
      bars.push(bar(bars.length, price, Math.max(price, close), Math.min(price, close), close))
      price = close
    }
  }
  bars.push(
    bar(140, 118, 118, 115, 115),
    bar(141, 115, 115, 113, 113),
    bar(142, 113, 113, 111, 111),
    bar(143, 111, 111, 97, 97),
    bar(144, 97, 122, 96, 122),
  )
  for (const data of [bars, mirror({ bars, pivots: [] }).bars]) {
    const states = [143, 144, 145].map((length) => {
      const frame = data.slice(0, length)
      return calculateDevelopingStructure(frame, calculateSegments(frame))
    })
    assert.deepEqual(
      states.map((s) => [s.type, s.segment.from.index, s.segment.to.index]),
      [
        ['signal', 130, 139],
        ['continuing', 139, 143],
        ['signal', 139, 144],
      ],
    )
  }
})
