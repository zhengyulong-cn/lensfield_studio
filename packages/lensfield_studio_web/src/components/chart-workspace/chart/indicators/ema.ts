import type { CandlestickData, LineData, Time } from 'lightweight-charts'

/** EMA starts at the first close and uses the standard 2 / (period + 1) multiplier. */
export function calculateEma(data: CandlestickData<Time>[], period: number): LineData<Time>[] {
  if (!Number.isInteger(period) || period < 1)
    throw new RangeError('EMA period must be a positive integer')
  const alpha = 2 / (period + 1)
  let previous: number | undefined
  return data.map(({ time, close }) => {
    previous = previous === undefined ? close : alpha * close + (1 - alpha) * previous
    return { time, value: previous }
  })
}
