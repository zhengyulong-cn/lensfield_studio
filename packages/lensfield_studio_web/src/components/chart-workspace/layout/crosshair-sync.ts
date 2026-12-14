import type { IChartApi, ISeriesApi, MouseEventParams, Time } from 'lightweight-charts'
import type { KlineChartData } from '../chart'

function seconds(time: Time): number {
  if (typeof time === 'number') return time
  if (typeof time === 'string') return Date.parse(time) / 1000
  return Date.UTC(time.year, time.month - 1, time.day) / 1000
}

// Match the backend's Beijing-time trading day: an evening session starts the next trading day.
function tradingDay(timestamp: number): number {
  const local = timestamp + 8 * 3600
  const hour = (((local % 86400) + 86400) % 86400) / 3600
  return Math.floor(local / 86400) + (hour >= 21 ? 1 : 0)
}

/** K-line times denote bar ends. A larger-period bar covers (previous end, current end]. */
export function resolveCrosshairBar(
  bars: KlineChartData[],
  time: Time,
  sourcePeriod: number,
  targetPeriod: number,
): KlineChartData | null {
  const timestamp = seconds(time)
  if (!Number.isFinite(timestamp) || !bars.length) return null
  let left = 0,
    right = bars.length
  while (left < right) {
    const middle = Math.floor((left + right) / 2)
    if (seconds(bars[middle].time) < timestamp) left = middle + 1
    else right = middle
  }
  const candidate = bars[left]
  if (!candidate) return null
  const end = seconds(candidate.time)
  if (end === timestamp) return candidate
  if (targetPeriod <= sourcePeriod || tradingDay(timestamp) !== tradingDay(end)) return null
  // The first loaded bar has no previous endpoint; avoid projecting across an unknown history gap.
  if (left === 0 && timestamp <= end - targetPeriod) return null
  return candidate
}

type Participant = {
  id: number
  chart: IChartApi
  series: ISeriesApi<'Candlestick'>
  interval: number
  getData: () => KlineChartData[]
  container: HTMLElement
  onCrosshairTime?: (time: Time | null) => void
}

/** Only a real pointer can take ownership. Recalculate the owner's time on scroll and data updates. */
export function createCrosshairSync() {
  const charts = new Map<number, Participant>()
  let owner: number | null = null
  function clear(id: number) {
    if (owner !== id) return
    owner = null
    for (const participant of charts.values()) {
      participant.onCrosshairTime?.(null)
      if (participant.id !== id) participant.chart.clearCrosshairPosition()
    }
  }
  function register(participant: Participant) {
    const { chart, series, id, interval, container } = participant
    charts.set(id, participant)
    const move = (event: MouseEventParams<Time>) => {
      if (!event.sourceEvent && owner !== id) return
      if (event.time === undefined || !event.point) {
        clear(id)
        return
      }
      owner = id
      participant.onCrosshairTime?.(event.time)
      if (charts.size === 1) return
      const price = event.paneIndex === 0 ? series.coordinateToPrice(event.point.y) : null
      for (const target of charts.values()) {
        if (target.id === id) continue
        const bar = resolveCrosshairBar(target.getData(), event.time, interval, target.interval)
        // Lightweight Charts does not emit a move event for setCrosshairPosition.
        target.onCrosshairTime?.(bar?.time ?? null)
        if (!bar) {
          target.chart.clearCrosshairPosition()
          continue
        }
        const scale = target.chart.timeScale()
        const x = scale.timeToCoordinate(bar.time)
        const visible = scale.getVisibleLogicalRange()
        if (x !== null && visible && (x < 0 || x >= scale.width())) {
          const position = scale.coordinateToLogical(x)
          if (position !== null) {
            const half = (visible.to - visible.from) / 2
            scale.setVisibleLogicalRange({ from: position - half, to: position + half })
          }
        }
        target.chart.setCrosshairPosition(price ?? bar.close, bar.time, target.series)
      }
    }
    const leave = () => clear(id)
    chart.subscribeCrosshairMove(move)
    container.addEventListener('pointerleave', leave)
    return () => {
      clear(id)
      chart.unsubscribeCrosshairMove(move)
      container.removeEventListener('pointerleave', leave)
      if (charts.get(id) === participant) charts.delete(id)
    }
  }
  return { register }
}

export type CrosshairSync = ReturnType<typeof createCrosshairSync>
