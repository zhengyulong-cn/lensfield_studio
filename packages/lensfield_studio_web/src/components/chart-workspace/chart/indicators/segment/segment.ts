import type { CandlestickData, Time } from 'lightweight-charts'
import { calculateEma } from '../ema.ts'

type Candle = CandlestickData<Time>

export type SegmentPivot = {
  kind: 1 | -1
  index: number
  price: number
  upper: number | null
  lower: number | null
}
export type ConfirmedPoint = { kind: 1 | -1; index: number; price: number }
export type DevelopingSegment = {
  from: ConfirmedPoint
  to: { index: number; price: number }
  replacesLastSegment: boolean
  insufficientDistance: boolean
}

const LEFT_BARS = 4
const RIGHT_BARS = 3
export const MINIMUM_DISTANCE = 3
const PIVOT_TOLERANCE_PERIOD = 80

/** Confirm the bar three bars ago: left ties are allowed; right ties are not. */
export function isConfirmedHigh(bars: Candle[], currentIndex: number, ema: number): boolean {
  if (currentIndex < LEFT_BARS + RIGHT_BARS || currentIndex >= bars.length) return false
  const candidateIndex = currentIndex - RIGHT_BARS
  const high = bars[candidateIndex].high
  if (high <= ema) return false
  for (let i = candidateIndex - LEFT_BARS; i < candidateIndex; i++)
    if (bars[i].high > high) return false
  for (let i = candidateIndex + 1; i <= currentIndex; i++) if (bars[i].high >= high) return false
  return true
}

export function isConfirmedLow(bars: Candle[], currentIndex: number, ema: number): boolean {
  if (currentIndex < LEFT_BARS + RIGHT_BARS || currentIndex >= bars.length) return false
  const candidateIndex = currentIndex - RIGHT_BARS
  const low = bars[candidateIndex].low
  if (low >= ema) return false
  for (let i = candidateIndex - LEFT_BARS; i < candidateIndex; i++)
    if (bars[i].low < low) return false
  for (let i = candidateIndex + 1; i <= currentIndex; i++) if (bars[i].low <= low) return false
  return true
}

/** Sample standard deviation of the most recent candle body sizes. */
export function calculatePivotTolerance(bodies: number[], currentIndex: number): number | null {
  if (currentIndex < PIVOT_TOLERANCE_PERIOD - 1) return null
  const sample = bodies.slice(currentIndex - PIVOT_TOLERANCE_PERIOD + 1, currentIndex + 1)
  const mean = sample.reduce((sum, value) => sum + value, 0) / PIVOT_TOLERANCE_PERIOD
  return Math.sqrt(
    sample.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (PIVOT_TOLERANCE_PERIOD - 1),
  )
}

/** Build a zone for a pivot at the supplied candle and volatility tolerance. */
export function createPivot(
  bars: Candle[],
  kind: 1 | -1,
  index: number,
  price: number,
  tolerance: number | null,
): SegmentPivot {
  const bar = bars[index]
  const center = kind === 1 ? Math.max(bar.open, bar.close) : Math.min(bar.open, bar.close)
  return {
    kind,
    index,
    price,
    upper: kind === 1 ? bar.high : tolerance === null ? null : center + tolerance,
    lower: kind === 1 ? (tolerance === null ? null : center - tolerance) : bar.low,
  }
}

/** Replace a same-direction extreme, or add an opposite pivot if distance and swing allow it. */
export function processPivot(
  pivots: SegmentPivot[],
  candidate: SegmentPivot,
  tolerance: number | null,
): void {
  const last = pivots.at(-1)
  if (!last) {
    pivots.push(candidate)
    return
  }
  if (last.kind === candidate.kind) {
    if (candidate.kind === 1 ? candidate.price > last.price : candidate.price < last.price)
      pivots[pivots.length - 1] = candidate
    return
  }
  const distance = candidate.index - last.index
  const swing = Math.abs(candidate.price - last.price)
  const multiplier = distance <= 2 ? 7 : distance === 3 ? 5 : 1
  if (
    distance > MINIMUM_DISTANCE
      ? swing >= (tolerance ?? 0)
      : tolerance !== null && swing >= tolerance * multiplier
  )
    pivots.push(candidate)
}

/** Find all K-line high/low candidates before segment filtering. */
export function calculateConfirmedPoints(bars: Candle[]): ConfirmedPoint[] {
  const points: ConfirmedPoint[] = []
  const ema = calculateEma(bars, 20)
  for (let i = LEFT_BARS + RIGHT_BARS; i < bars.length; i++) {
    const pivotIndex = i - RIGHT_BARS
    const candidate = bars[pivotIndex]
    if (isConfirmedHigh(bars, i, ema[pivotIndex].value))
      points.push({ kind: 1, index: pivotIndex, price: candidate.high })
    if (isConfirmedLow(bars, i, ema[pivotIndex].value))
      points.push({ kind: -1, index: pivotIndex, price: candidate.low })
  }
  return points
}

export function calculateSegments(
  bars: Candle[],
  points = calculateConfirmedPoints(bars),
): SegmentPivot[] {
  const pivots: SegmentPivot[] = []
  const bodies = bars.map((bar) => Math.abs(bar.close - bar.open))
  for (const point of points) {
    const tolerance = calculatePivotTolerance(bodies, point.index + RIGHT_BARS)
    processPivot(
      pivots,
      createPivot(bars, point.kind, point.index, point.price, tolerance),
      tolerance,
    )
  }
  return pivots
}

/** The confirmed endpoint anchors the search even when a new extreme appears. */
export function calculateDevelopingSegment(
  bars: Candle[],
  pivots: SegmentPivot[],
): DevelopingSegment | null {
  const last = pivots.at(-1)
  const previous = pivots.at(-2)
  const currentIndex = bars.length - 1
  if (
    !last ||
    !previous ||
    last.kind === previous.kind ||
    previous.index < 0 ||
    last.index <= previous.index ||
    last.index >= currentIndex
  )
    return null
  const ema = calculateEma(bars, 20)
  let crossed = false
  let highIndex = last.index
  let lowIndex = last.index
  for (let i = last.index + 1; i <= currentIndex; i++) {
    const bar = bars[i]
    if (last.kind === -1 ? bar.high > ema[i].value : bar.low < ema[i].value) crossed = true
    if (bar.high > bars[highIndex].high) highIndex = i
    if (bar.low < bars[lowIndex].low) lowIndex = i
  }

  const from = crossed ? last : previous
  const index = from.kind === -1 ? highIndex : lowIndex
  if (index - from.index <= MINIMUM_DISTANCE) {
    return { from: previous, to: last, replacesLastSegment: true, insufficientDistance: true }
  }
  const price = from.kind === -1 ? bars[index].high : bars[index].low
  return {
    from,
    to: index === last.index ? last : { index, price },
    replacesLastSegment: !crossed,
    insufficientDistance: false,
  }
}
