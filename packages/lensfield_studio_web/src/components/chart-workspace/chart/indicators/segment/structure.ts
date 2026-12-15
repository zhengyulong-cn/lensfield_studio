import type { SegmentPivot } from './segment.ts'

type Zone = Pick<SegmentPivot, 'upper' | 'lower'>
export type ZoneRelation = 'less' | 'equal' | 'greater'
export type StructureSignal = { kind: 1 | -1; index: number; price: number; pattern: number }

export function isResistanceStructure(signal: StructureSignal): boolean {
  return signal.pattern === 5 || signal.pattern === 7 || signal.pattern === 8
}

/** Describe the exact matched relations, ordered from the oldest to the latest point. */
export function formatStructureLabel(signal: StructureSignal): string {
  if (signal.pattern === 7) {
    return signal.kind === 1 ? 'H1=H2 & H2=H3, 多头受阻' : 'L1=L2 & L2=L3, 空头受阻'
  }
  if (signal.pattern === 5) return signal.kind === -1 ? 'L1=L2<L3, 空头受阻' : 'H1=H2>H3, 多头受阻'
  if (signal.pattern === 8) return signal.kind === -1 ? 'L1<L2=L3, 空头受阻' : 'H1>H2=H3, 多头受阻'
  const forward = signal.kind === -1 ? '<' : '>'
  const backward = signal.kind === -1 ? '>' : '<'
  const relations = [
    [forward, forward, forward],
    ['=', forward, forward],
    [forward, '=', forward],
    [forward, forward, '='],
    ['=', forward, '='],
    [backward, forward, forward],
  ] as const
  const [first, second, other] = relations[signal.pattern - 1]
  const same = signal.kind === -1 ? 'L' : 'H'
  const opposite = signal.kind === -1 ? 'H' : 'L'
  return `${same}1${first}${same}2${second}${same}3 & ${opposite}1${other}${opposite}2`
}

/** Compare zones directly; touching boundaries count as overlap. */
export function compareZones(left: Zone, right: Zone): ZoneRelation | null {
  if (left.upper === null || left.lower === null || right.upper === null || right.lower === null)
    return null
  if (left.upper < right.lower) return 'less'
  if (left.lower > right.upper) return 'greater'
  return 'equal'
}

/** Match directional structures and resistance, mirrored for highs and lows. */
export function matchStructure(pivots: SegmentPivot[]): StructureSignal | null {
  const current = pivots.at(-1)
  if (!current) return null
  const same = pivots.filter((pivot) => pivot.kind === current.kind).slice(-3)
  const opposite = pivots.filter((pivot) => pivot.kind !== current.kind).slice(-2)
  if (same.length < 3) return null
  const r1 = compareZones(same[0], same[1])
  const r2 = compareZones(same[1], same[2])
  if (r1 === 'equal' && r2 === 'equal') {
    return { kind: current.kind, index: current.index, price: current.price, pattern: 7 }
  }
  if (opposite.length < 2) return null
  const r3 = compareZones(opposite[0], opposite[1])
  if (!r1 || !r2 || !r3) return null
  const forward: ZoneRelation = current.kind === -1 ? 'less' : 'greater'
  const backward: ZoneRelation = current.kind === -1 ? 'greater' : 'less'
  if (r1 === 'equal' && r2 === forward && r3 !== forward) {
    return { kind: current.kind, index: current.index, price: current.price, pattern: 5 }
  }
  if (r1 === forward && r2 === 'equal' && r3 !== forward) {
    return { kind: current.kind, index: current.index, price: current.price, pattern: 8 }
  }
  const patterns: [number, ZoneRelation, ZoneRelation, ZoneRelation][] = [
    [1, forward, forward, forward],
    [2, 'equal', forward, forward],
    [3, forward, 'equal', forward],
    [4, forward, forward, 'equal'],
    [6, backward, forward, forward],
  ]
  const pattern = patterns.find(([, a, b, c]) => a === r1 && b === r2 && c === r3)
  return !pattern
    ? null
    : { kind: current.kind, index: current.index, price: current.price, pattern: pattern[0] }
}

/** Evaluate each confirmed pivot using only pivots at or before it. */
export function calculateStructures(pivots: SegmentPivot[]): StructureSignal[] {
  const result: StructureSignal[] = []
  const seen: SegmentPivot[] = []
  for (const pivot of pivots) {
    seen.push(pivot)
    const match = matchStructure(seen)
    if (match) result.push(match)
  }
  return result
}
