import type { SegmentPivot } from './segment.ts'

type Zone = Pick<SegmentPivot, 'upper' | 'lower'>
export type ZoneRelation = 'less' | 'equal' | 'greater'
export type StructureSignal = { kind: 1 | -1; index: number; price: number; pattern: number }

/** Describe the exact matched relations, ordered from the oldest to the latest point. */
export function formatStructureLabel(signal: StructureSignal): string {
  if (signal.pattern === 7) {
    return signal.kind === 1 ? 'H1=H2 & H2=H3' : 'L1=L2 & L2=L3'
  }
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

/** The six stated patterns; mirror less/greater for bearish structures. */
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
  const patterns: [ZoneRelation, ZoneRelation, ZoneRelation][] = [
    [forward, forward, forward],
    ['equal', forward, forward],
    [forward, 'equal', forward],
    [forward, forward, 'equal'],
    ['equal', forward, 'equal'],
    [backward, forward, forward],
  ]
  const pattern = patterns.findIndex(([a, b, c]) => a === r1 && b === r2 && c === r3)
  return pattern < 0
    ? null
    : { kind: current.kind, index: current.index, price: current.price, pattern: pattern + 1 }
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
