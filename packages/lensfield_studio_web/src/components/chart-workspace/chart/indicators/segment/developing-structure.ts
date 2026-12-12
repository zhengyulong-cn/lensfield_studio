import type { CandlestickData, Time } from 'lightweight-charts'
import { calculateCandleSignalFlags } from '../candle-signals.ts'
import { calculatePivotTolerance, createPivot, MINIMUM_DISTANCE } from './segment.ts'
import type { DevelopingSegment, SegmentPivot } from './segment.ts'
import { matchStructure } from './structure.ts'
import type { StructureSignal } from './structure.ts'

type Direction = 'up' | 'down'
export type DevelopingStructureStatus =
  | { type: 'unavailable' }
  | { type: 'conflict'; index: number; segment: DevelopingSegment | null }
  | {
      type: 'continuing' | 'signal'
      direction: Direction
      segment: DevelopingSegment
      structure: StructureSignal | null
      insufficientData: boolean
    }

/** Evaluate the actual starting pivot using only endpoints at or before it. */
function matchContinuationStructure(pivots: SegmentPivot[], start: SegmentPivot) {
  const history = pivots.slice(0, pivots.indexOf(start) + 1)
  const structure = matchStructure(history)
  if (structure) return { structure, insufficientData: false }
  const same = history.filter((pivot) => pivot.kind === start.kind).slice(-3)
  const opposite = history.filter((pivot) => pivot.kind !== start.kind).slice(-2)
  const insufficientData =
    same.length < 3 ||
    opposite.length < 2 ||
    [...same, ...opposite].some((pivot) => pivot.upper === null || pivot.lower === null)
  return { structure: null, insufficientData }
}

/** Use the latest pattern after the confirmed endpoint for both the line and its status. */
export function calculateDevelopingStructure(
  bars: CandlestickData<Time>[],
  pivots: SegmentPivot[],
): DevelopingStructureStatus {
  const last = pivots.at(-1)
  const previous = pivots.at(-2)
  if (
    !last ||
    !previous ||
    previous.kind === last.kind ||
    previous.index >= last.index ||
    last.index >= bars.length - 1
  )
    return { type: 'unavailable' }

  const flags = calculateCandleSignalFlags(bars)
  let index = bars.length - 1
  for (; index > last.index; index--) {
    const signal = flags[index]
    if (
      signal.rawBullishEngulfing ||
      signal.rawBearishEngulfing ||
      signal.longUpperShadow ||
      signal.longLowerShadow
    )
      break
  }
  if (index <= last.index) return { type: 'unavailable' }
  const tooClose = index - last.index < MINIMUM_DISTANCE + 1
  const originalSegment: DevelopingSegment = {
    from: previous,
    to: last,
    replacesLastSegment: true,
  }
  const signal = flags[index]
  const bullish = signal.rawBullishEngulfing || signal.longLowerShadow
  const bearish = signal.rawBearishEngulfing || signal.longUpperShadow
  if (bullish && bearish)
    return { type: 'conflict', index, segment: tooClose ? originalSegment : null }

  const bar = bars[index]
  // Mirror the four cases around the last confirmed high or low.
  const extendsPrevious =
    tooClose ||
    (last.kind === 1 ? bullish || bar.high >= last.price : bearish || bar.low <= last.price)
  const direction: Direction = extendsPrevious
    ? last.kind === 1
      ? 'up'
      : 'down'
    : last.kind === 1
      ? 'down'
      : 'up'
  const reversal = direction === 'up' ? bearish : bullish
  const keepsPreviousEnd =
    extendsPrevious &&
    !reversal &&
    (last.kind === 1 ? bar.high <= last.price : bar.low >= last.price)
  const segment: DevelopingSegment =
    tooClose || keepsPreviousEnd
      ? originalSegment
      : {
          from: extendsPrevious ? previous : last,
          to: { index, price: direction === 'up' ? bar.high : bar.low },
          replacesLastSegment: extendsPrevious,
        }
  if (!reversal) {
    const start = extendsPrevious ? previous : last
    return { type: 'continuing', direction, segment, ...matchContinuationStructure(pivots, start) }
  }

  const tolerance = calculatePivotTolerance(
    bars.map((item) => Math.abs(item.close - item.open)),
    index,
  )
  // A reversal extending the existing segment replaces its confirmed endpoint.
  // Do not count that endpoint as a separate H/L when evaluating the candidate.
  const history = pivots.filter(
    (pivot) => pivot.index < index && (!extendsPrevious || pivot !== last),
  )
  const recentHighs = history.filter((pivot) => pivot.kind === 1).slice(-2)
  const recentLows = history.filter((pivot) => pivot.kind === -1).slice(-2)
  const insufficientData =
    tolerance === null ||
    recentHighs.length < 2 ||
    recentLows.length < 2 ||
    [...recentHighs, ...recentLows].some((pivot) => pivot.upper === null || pivot.lower === null)
  const candidate = createPivot(
    bars,
    direction === 'up' ? 1 : -1,
    index,
    direction === 'up' ? bar.high : bar.low,
    tolerance,
  )
  return {
    type: 'signal',
    direction,
    segment,
    insufficientData,
    structure: insufficientData ? null : matchStructure([...history, candidate]),
  }
}
