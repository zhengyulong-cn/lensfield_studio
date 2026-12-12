import type { UTCTimestamp } from 'lightweight-charts'
import type { KlineChartData } from '../../components/chart-workspace/types'

export type ApiKline = {
  date_time: string
  open: number | string
  high: number | string
  low: number | string
  close: number | string
  volume?: number | string | null
}

/** Keep valid price bars even when volume is missing or malformed. */
export function normalizeKline(row: ApiKline): KlineChartData | null {
  const time = Math.floor(Date.parse(row.date_time) / 1000)
  const open = Number(row.open),
    high = Number(row.high),
    low = Number(row.low),
    close = Number(row.close)
  if (![time, open, high, low, close].every(Number.isFinite)) return null
  const volume = row.volume == null || row.volume === '' ? undefined : Number(row.volume)
  return {
    time: time as UTCTimestamp,
    open,
    high,
    low,
    close,
    volume: volume !== undefined && Number.isFinite(volume) && volume >= 0 ? volume : undefined,
  }
}
