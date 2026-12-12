import { HistogramSeries } from 'lightweight-charts'
import type {
  CandlestickData,
  HistogramData,
  IChartApi,
  ISeriesApi,
  Time,
} from 'lightweight-charts'
import type { IndicatorHandle } from './chart'

const VOLUME_WINDOW = 80
const HIGH_VOLUME_COLOR = '#eab308'
const EXTREME_VOLUME_COLOR = '#ff5400'

/** Color volume against the current 80-bar average, including the current bar. */
export function calculateVolume(bars: CandlestickData<Time>[]): HistogramData<Time>[] {
  const points: HistogramData<Time>[] = []
  const volumes = bars.map((bar) => {
    const value = bar.customValues?.volume
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
  })
  let sum = 0
  let validCount = 0
  for (let i = 0; i < bars.length; i++) {
    const volume = volumes[i]
    if (volume !== null) {
      sum += volume
      validCount++
    }
    if (i >= VOLUME_WINDOW && volumes[i - VOLUME_WINDOW] !== null) {
      sum -= volumes[i - VOLUME_WINDOW]!
      validCount--
    }
    if (volume === null) continue
    const bar = bars[i]
    let color = bar.close >= bar.open ? 'rgba(224, 90, 90, 0.5)' : 'rgba(22, 160, 133, 0.5)'
    if (validCount === VOLUME_WINDOW) {
      const average = sum / VOLUME_WINDOW
      const previous = volumes[i - 1]
      const threshold = average * 1.2
      if (volume > average * 3) color = EXTREME_VOLUME_COLOR
      else if (volume > threshold && previous !== null && previous !== threshold)
        color = HIGH_VOLUME_COLOR
    }
    points.push({ time: bar.time, value: volume, color })
  }
  return points
}

/** Overlay volume on its own price scale without changing the candlestick scale. */
export function applyVolumeIndicator(
  chart: IChartApi,
  source: ISeriesApi<'Candlestick'>,
): IndicatorHandle {
  const series = chart.addSeries(
    HistogramSeries,
    {
      priceScaleId: 'volume',
      priceFormat: { type: 'volume' },
      priceLineVisible: false,
      lastValueVisible: false,
    },
    0,
  )
  series.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } })
  const update = () =>
    series.setData(calculateVolume(source.data().filter((bar) => 'close' in bar)))
  source.subscribeDataChanged(update)
  update()
  return {
    dispose: () => {
      source.unsubscribeDataChanged(update)
      chart.removeSeries(series)
    },
  }
}
