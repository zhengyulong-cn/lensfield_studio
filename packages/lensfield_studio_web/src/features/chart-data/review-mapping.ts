import type { KlineChartData } from '../../components/chart-workspace/types.ts'
import type { TradeReview } from '../../components/chart-workspace/review/review.ts'
import type { Trade } from '../trade-records/model.ts'

function lowerBound(values: number[], target: number) {
  let start = 0
  let end = values.length
  while (start < end) {
    const middle = Math.floor((start + end) / 2)
    if (values[middle] < target) start = middle + 1
    else end = middle
  }
  return start
}

export function mapOtherReviews(
  trades: Trade[],
  selectedId: number,
  history: KlineChartData[],
  baseTimes: number[],
): TradeReview[] {
  const candleTimes = history.map((bar) => Number(bar.time))
  function fill(time: string | null, price: number | null) {
    if (!time || price === null) return null
    const timestamp = Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(time) ? time : time + '+08:00') / 1000
    if (!Number.isFinite(timestamp)) return null
    const baseIndex = lowerBound(baseTimes, timestamp)
    const baseTime = baseTimes[baseIndex]
    if (baseTime === undefined || baseTime - timestamp > 300) return null
    const index = lowerBound(candleTimes, baseTime)
    return index < candleTimes.length ? { index, price } : null
  }
  return trades
    .filter((trade) => trade.id !== selectedId)
    .map((trade) => ({
      id: trade.id,
      direction: trade.direction,
      open: fill(trade.open_time, trade.open_price),
      close: fill(trade.close_time, trade.close_price),
      closed: trade.close_time !== null,
    }))
    .filter((trade) => trade.open || trade.close)
}
