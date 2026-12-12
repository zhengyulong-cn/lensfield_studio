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
    (last.kind === 1
      ? bearish
        ? bar.high >= last.price
        : bar.low >= last.price
      : bullish
        ? bar.low <= last.price
        : bar.high <= last.price)
  const direction: Direction = extendsPrevious
    ? last.kind === 1
      ? 'up'
      : 'down'
    : last.kind === 1
      ? 'down'
      : 'up'
  const reversal = direction === 'up' ? bearish : bullish
  const segment: DevelopingSegment = tooClose
    ? originalSegment
    : {
        from: extendsPrevious ? previous : last,
        to: { index, price: direction === 'up' ? bar.high : bar.low },
        replacesLastSegment: extendsPrevious,
      }
  if (!reversal)
    return { type: 'continuing', direction, segment, structure: null, insufficientData: false }

  const tolerance = calculatePivotTolerance(
    bars.map((item) => Math.abs(item.close - item.open)),
    index,
  )
  const history = pivots.filter((pivot) => pivot.index < index)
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
