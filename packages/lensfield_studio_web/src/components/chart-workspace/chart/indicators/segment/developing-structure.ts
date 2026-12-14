import type { CandlestickData, Time } from 'lightweight-charts'
import { calculateCandleSignalFlags } from '../candle-signals.ts'
import { calculateDevelopingSegment, calculatePivotTolerance, createPivot } from './segment.ts'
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

/** Use the same comparison rules for confirmed starts and provisional ends. */
function matchAtEndpoint(history: SegmentPivot[]) {
  const structure = matchStructure(history)
  if (structure) return { structure, insufficientData: false }
  const current = history.at(-1)!
  const same = history.filter((pivot) => pivot.kind === current.kind).slice(-3)
  const opposite = history.filter((pivot) => pivot.kind !== current.kind).slice(-2)
  const insufficientData =
    same.length < 3 ||
    opposite.length < 2 ||
    [...same, ...opposite].some((pivot) => pivot.upper === null || pivot.lower === null)
  return { structure: null, insufficientData }
}

function latestPattern(bars: CandlestickData<Time>[], after: number) {
  const flags = calculateCandleSignalFlags(bars)
  for (let index = bars.length - 1; index > after; index--) {
    const flag = flags[index]
    const bullish = flag.rawBullishEngulfing || flag.longLowerShadow
    const bearish = flag.rawBearishEngulfing || flag.longUpperShadow
    if (bullish || bearish) return { index, bullish, bearish }
  }
  return null
}

export function calculateDevelopingStructure(
  bars: CandlestickData<Time>[],
  pivots: SegmentPivot[],
): DevelopingStructureStatus {
  const segment = calculateDevelopingSegment(bars, pivots)
  const last = pivots.at(-1)
  if (!segment || !last) return { type: 'unavailable' }

  const pattern = latestPattern(bars, last.index)
  if (!pattern) return { type: 'unavailable' }
  if (pattern.bullish && pattern.bearish) {
    return {
      type: 'conflict',
      index: pattern.index,
      segment: segment.insufficientDistance ? segment : null,
    }
  }

  const direction = segment.from.kind === -1 ? 'up' : 'down'
  const reversal = direction === 'up' ? pattern.bearish : pattern.bullish
  // Stop at the actual start, so an extended endpoint never counts twice.
  const history = segment.replacesLastSegment ? pivots.slice(0, -1) : pivots.slice()
  if (reversal) {
    const { index, price } = segment.to
    if (index === last.index) {
      history.push(last)
    } else {
      const bodies = bars.map((bar) => Math.abs(bar.close - bar.open))
      const tolerance = calculatePivotTolerance(bodies, index)
      history.push(createPivot(bars, direction === 'up' ? 1 : -1, index, price, tolerance))
    }
  }
  return {
    type: reversal ? 'signal' : 'continuing',
    direction,
    segment,
    ...matchAtEndpoint(history),
  }
}
