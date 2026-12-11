import type { KlineChartData, LiveCandle } from './types'

function timeKey(time: KlineChartData['time']): number {
  if (typeof time === 'number') return time
  if (typeof time === 'string') return Date.parse(time) / 1000
  return Date.UTC(time.year, time.month - 1, time.day) / 1000
}

/** Merge a live candle into ordered history, replacing the affected in-progress bucket. */
export function mergeCandles(history: KlineChartData[], live: LiveCandle | null): KlineChartData[] {
  const candles = new Map(history.map((candle) => [timeKey(candle.time), candle]))
  const liveTime = live ? timeKey(live.candle.time) : null
  if (live && liveTime !== null && liveTime >= Math.max(...candles.keys(), -Infinity)) {
    if (live.bucketStart !== null) {
      for (const time of candles.keys())
        if (time >= live.bucketStart && time <= liveTime) candles.delete(time)
    }
    candles.set(liveTime, live.candle)
  }
  return [...candles.entries()].sort(([a], [b]) => a - b).map(([, candle]) => candle)
}
