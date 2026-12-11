import type { CandlestickData, HistogramData, LineData, Time } from 'lightweight-charts'
import { calculateEma } from './ema'

export function calculateMacd(data: CandlestickData<Time>[]): {
  diff: LineData<Time>[]
  dea: LineData<Time>[]
  histogram: HistogramData<Time>[]
} {
  const fast = calculateEma(data, 4)
  const slow = calculateEma(data, 20)
  const diff = fast.map((point, index) => ({
    time: point.time,
    value: point.value - slow[index].value,
  }))
  const alpha = 2 / 13
  let previous: number | undefined
  const dea = diff.map(({ time, value }) => {
    previous = previous === undefined ? value : alpha * value + (1 - alpha) * previous
    return { time, value: previous }
  })
  const histogram = diff.map(({ time, value }, index) => {
    const bar = (value - dea[index].value) * 2
    return { time, value: bar, color: bar >= 0 ? '#e05a5a' : '#16a085' }
  })
  return { diff, dea, histogram }
}
