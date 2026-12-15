import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calculateStructures,
  compareZones,
  formatStructureLabel,
  matchStructure,
} from '../src/components/chart-workspace/chart/indicators/segment/structure.ts'

const ranges = [
  [
    [
      [0, 1],
      [4, 5],
      [8, 9],
    ],
    [
      [20, 21],
      [24, 25],
    ],
  ],
  [
    [
      [0, 2],
      [1, 3],
      [5, 7],
    ],
    [
      [20, 21],
      [24, 25],
    ],
  ],
  [
    [
      [0, 1],
      [4, 6],
      [5, 7],
    ],
    [
      [20, 21],
      [24, 25],
    ],
  ],
  [
    [
      [0, 1],
      [4, 5],
      [8, 9],
    ],
    [
      [20, 22],
      [21, 23],
    ],
  ],
  [
    [
      [0, 2],
      [1, 3],
      [5, 7],
    ],
    [
      [20, 22],
      [21, 23],
    ],
  ],
  [
    [
      [5, 6],
      [0, 1],
      [4, 5],
    ],
    [
      [20, 21],
      [24, 25],
    ],
  ],
]

function pivotsFor(pattern, kind) {
  const [same, other] = ranges[pattern]
  const zone = (range, pointKind, index) => {
    const [lower, upper] = kind === -1 ? range : [-range[1], -range[0]]
    return { kind: pointKind, index, lower, upper, price: (lower + upper) / 2 }
  }
  return [
    zone(same[0], kind, 0),
    zone(other[0], -kind, 1),
    zone(same[1], kind, 2),
    zone(other[1], -kind, 3),
    zone(same[2], kind, 4),
  ]
}

test('all six patterns match for lows and their inverted mirrors for highs', () => {
  const labels = [
    ['L1<L2<L3 & H1<H2', 'H1>H2>H3 & L1>L2'],
    ['L1=L2<L3 & H1<H2', 'H1=H2>H3 & L1>L2'],
    ['L1<L2=L3 & H1<H2', 'H1>H2=H3 & L1>L2'],
    ['L1<L2<L3 & H1=H2', 'H1>H2>H3 & L1=L2'],
    ['L1=L2<L3, 空头受阻', 'H1=H2>H3, 多头受阻'],
    ['L1>L2<L3 & H1<H2', 'H1<H2>H3 & L1>L2'],
  ]
  for (let i = 0; i < ranges.length; i++) {
    for (const kind of [-1, 1]) {
      const pivots = pivotsFor(i, kind)
      assert.deepEqual(matchStructure(pivots), {
        kind,
        index: 4,
        price: pivots[4].price,
        pattern: i + 1,
      })
      assert.deepEqual(calculateStructures(pivots), [matchStructure(pivots)])
      assert.equal(formatStructureLabel(matchStructure(pivots)), labels[i][kind === -1 ? 0 : 1])
    }
  }
})

test('equal first pair is resistance for equal or reversed opposite zones', () => {
  for (const kind of [-1, 1]) {
    for (const oppositeRelation of ['equal', 'reversed']) {
      const pivots = pivotsFor(4, kind)
      if (oppositeRelation === 'reversed') {
        const zone = pivots[1]
        pivots[3] = {
          ...pivots[3],
          lower: zone.lower + (kind === -1 ? -10 : 10),
          upper: zone.upper + (kind === -1 ? -10 : 10),
        }
      }
      const result = matchStructure(pivots)
      assert.equal(result.pattern, 5)
      assert.equal(
        formatStructureLabel(result),
        kind === -1 ? 'L1=L2<L3, 空头受阻' : 'H1=H2>H3, 多头受阻',
      )
    }
    const directional = matchStructure(pivotsFor(1, kind))
    assert.equal(directional.pattern, 2)
    const missing = pivotsFor(4, kind).filter((pivot) => pivot.kind === kind)
    assert.equal(matchStructure(missing), null)
  }
})

test('equal second pair is resistance only when opposite zones overlap or reverse', () => {
  for (const kind of [-1, 1]) {
    const directional = pivotsFor(2, kind)
    assert.equal(matchStructure(directional).pattern, 3)
    for (const relation of ['equal', 'reversed']) {
      const pivots = pivotsFor(2, kind)
      const first = pivots[1]
      const offset = relation === 'equal' ? 0 : kind === -1 ? -10 : 10
      pivots[3] = { ...pivots[3], lower: first.lower + offset, upper: first.upper + offset }
      const result = matchStructure(pivots)
      assert.equal(result.pattern, 8)
      assert.equal(
        formatStructureLabel(result),
        kind === -1 ? 'L1<L2=L3, 空头受阻' : 'H1>H2=H3, 多头受阻',
      )
      assert.equal(calculateStructures(pivots).at(-1).pattern, 8)
    }
    const missing = pivotsFor(2, kind).filter((pivot) => pivot.kind === kind)
    assert.equal(matchStructure(missing), null)
    const missingZone = pivotsFor(2, kind)
    missingZone[3].lower = null
    assert.equal(matchStructure(missingZone), null)
  }
})

test('touching zones overlap, but overlapping is not transitive', () => {
  const a = { lower: 0, upper: 2 },
    b = { lower: 2, upper: 4 },
    c = { lower: 4, upper: 6 }
  assert.equal(compareZones(a, b), 'equal')
  assert.equal(compareZones(b, c), 'equal')
  assert.equal(compareZones(a, c), 'less')
})

test('three adjacent overlaps identify a triple rejection without requiring first/third overlap', () => {
  for (const kind of [1, -1]) {
    const pivots = [
      [0, 2],
      [2, 4],
      [4, 6],
    ].map(([lower, upper], index) => ({ kind, index, lower, upper, price: lower }))
    const result = matchStructure(pivots)
    assert.equal(compareZones(pivots[0], pivots[2]), 'less')
    assert.equal(result.pattern, 7)
    assert.equal(
      formatStructureLabel(result),
      kind === 1 ? 'H1=H2 & H2=H3, 多头受阻' : 'L1=L2 & L2=L3, 空头受阻',
    )
    assert.equal(calculateStructures(pivots).length, 1)
    assert.equal(matchStructure(pivots.map((p, i) => (i === 1 ? { ...p, upper: null } : p))), null)
  }
})

test('missing zones, insufficient points, and unlisted patterns do not match', () => {
  const pivots = pivotsFor(0, -1)
  assert.equal(matchStructure(pivots.slice(0, 4)), null)
  assert.equal(matchStructure(pivots.map((p, i) => (i === 0 ? { ...p, lower: null } : p))), null)
  const reversed = pivotsFor(0, 1).map((p) => ({ ...p, kind: -p.kind }))
  assert.equal(matchStructure(reversed), null)
})
