import type { KlineChartData } from '../types'
import type { CandleSignalFlags } from '../chart/indicators/candle-signals'
import { candleSignalMarkers } from '../chart/indicators/candle-signals.ts'
import type { VolumeLevel } from '../chart/indicators/volume'

export type CandleHistoryItem = {
  time: KlineChartData['time']
  markers: string[]
  volume: VolumeLevel
  bullish: boolean
  bearish: boolean
}

export function selectCandleHistory(
  bars: KlineChartData[],
  flags: CandleSignalFlags[],
  volumes: VolumeLevel[],
) {
  const items: CandleHistoryItem[] = []
  for (let index = flags.length - 1; index >= 0 && items.length < 3; index--) {
    const flag = flags[index]
    const { below, above } = candleSignalMarkers(flag)
    const markers = [below, above].filter(Boolean)
    if (!markers.length) continue
    items.push({
      time: bars[index].time,
      markers,
      volume: volumes[index] ?? 'unavailable',
      bullish: Boolean(below),
      bearish: Boolean(above),
    })
  }
  return items
}

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export function formatCandleTime(time: KlineChartData['time']) {
  if (typeof time === 'number') return timeFormatter.format(new Date(time * 1000))
  if (typeof time === 'string') return time
  return `${time.year}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`
}
