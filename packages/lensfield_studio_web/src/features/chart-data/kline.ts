import type { UTCTimestamp } from 'lightweight-charts'
import type { KlineChartData } from '../../components/chart-workspace/types'

export type ApiKline = {
  date_time: string
  open: number | string
  high: number | string
  low: number | string
  close: number | string
  volume?: number | string | null
  hold?: number | string | null
}

function quantity(value: number | string | null | undefined) {
  if (value == null || (typeof value === 'string' && !value.trim())) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

/** Keep valid price bars even when volume or open interest is unavailable. */
export function normalizeKline(row: ApiKline): KlineChartData | null {
  const time = Math.floor(Date.parse(row.date_time) / 1000)
  const open = Number(row.open),
    high = Number(row.high),
    low = Number(row.low),
    close = Number(row.close)
  if (![time, open, high, low, close].every(Number.isFinite)) return null
  return {
    time: time as UTCTimestamp,
    open,
    high,
    low,
    close,
    volume: quantity(row.volume),
    hold: quantity(row.hold),
  }
}
