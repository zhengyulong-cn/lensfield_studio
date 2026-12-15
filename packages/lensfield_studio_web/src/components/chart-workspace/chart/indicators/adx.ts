import { createSeriesMarkers, LineSeries, LineStyle } from 'lightweight-charts'
import type {
  AutoscaleInfo,
  CandlestickData,
  IChartApi,
  ISeriesApi,
  LineData,
  Time,
} from 'lightweight-charts'
import type { IndicatorHandle } from './chart'

export const ADX_PERIOD = 20
export const ADX_UPPER_THRESHOLD = 20
export const ADX_LOWER_THRESHOLD = 15

export type AdxState = '高位收敛' | '高位发散' | '超低位沉寂' | '低位收敛' | '低位发散'

/** Rebuild the state from the visible history so replay and live replacements agree. */
export function calculateAdxState(points: LineData<Time>[]): AdxState | null {
  let direction: '收敛' | '发散' | null = null
  let previousState: AdxState | null = null
  for (let i = 0; i < points.length; i++) {
    const value = points[i].value
    if (value < ADX_LOWER_THRESHOLD) {
      direction = null
      previousState = '超低位沉寂'
      continue
    }
    if (previousState === '超低位沉寂') {
      direction = '发散'
    } else if (i >= 2) {
      const a = points[i - 2].value
      const b = points[i - 1].value
      if (a >= b && b >= value && a > value) direction = '收敛'
      else if (a <= b && b <= value && a < value) direction = '发散'
    }
    previousState = direction
      ? value > ADX_UPPER_THRESHOLD
        ? direction === '收敛'
          ? '高位收敛'
          : '高位发散'
        : direction === '收敛'
          ? '低位收敛'
          : '低位发散'
      : null
  }
  return previousState
}

/** EMA-based ADX. REF requires a previous bar, so the first output uses the second candle. */
export function calculateAdx(data: CandlestickData<Time>[], period = ADX_PERIOD): LineData<Time>[] {
  if (!Number.isInteger(period) || period < 1)
    throw new RangeError('ADX period must be a positive integer')
  const alpha = 2 / (period + 1)
  let trEma: number | undefined
  let plusEma = 0
  let minusEma = 0
  let adxEma: number | undefined
  const result: LineData<Time>[] = []
  for (let i = 1; i < data.length; i++) {
    const bar = data[i]
    const previous = data[i - 1]
    const tr = Math.max(
      bar.high - bar.low,
      Math.abs(bar.high - previous.close),
      Math.abs(bar.low - previous.close),
    )
    const up = bar.high - previous.high
    const down = previous.low - bar.low
    const plus = up > down ? Math.max(up, 0) : 0
    const minus = down > up ? Math.max(down, 0) : 0
    if (trEma === undefined) {
      trEma = tr
      plusEma = plus
      minusEma = minus
    } else {
      trEma += alpha * (tr - trEma)
      plusEma += alpha * (plus - plusEma)
      minusEma += alpha * (minus - minusEma)
    }
    const diPlus = trEma === 0 ? 0 : (plusEma / trEma) * 100
    const diMinus = trEma === 0 ? 0 : (minusEma / trEma) * 100
    const sum = diPlus + diMinus
    const dx = sum === 0 ? 0 : (Math.abs(diPlus - diMinus) / sum) * 100
    adxEma = adxEma === undefined ? dx : adxEma + alpha * (dx - adxEma)
    result.push({ time: bar.time, value: adxEma })
  }
  return result
}

/** Attach ADX in its own pane and synchronize it with the source candles. */
export function applyAdxIndicator(
  chart: IChartApi,
  source: ISeriesApi<'Candlestick'>,
  paneIndex: number,
): IndicatorHandle {
  const series = chart.addSeries(
    LineSeries,
    {
      color: '#2563eb',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const info = original()
        if (!info?.priceRange) return info
        return {
          ...info,
          priceRange: {
            minValue: Math.min(info.priceRange.minValue, ADX_LOWER_THRESHOLD, ADX_UPPER_THRESHOLD),
            maxValue: Math.max(info.priceRange.maxValue, ADX_LOWER_THRESHOLD, ADX_UPPER_THRESHOLD),
          },
        }
      },
    },
    paneIndex,
  )
  // The white 20 line is outlined so it stays visible on the chart's white background.
  series.createPriceLine({
    price: ADX_UPPER_THRESHOLD,
    color: '#94a3b8',
    lineWidth: 3,
    lineStyle: LineStyle.Solid,
    axisLabelVisible: false,
    title: '',
  })
  series.createPriceLine({
    price: ADX_UPPER_THRESHOLD,
    color: '#ffffff',
    lineWidth: 1,
    lineStyle: LineStyle.Solid,
    axisLabelVisible: false,
    title: '',
  })
  series.createPriceLine({
    price: ADX_LOWER_THRESHOLD,
    color: '#dc2626',
    lineWidth: 1,
    lineStyle: LineStyle.Solid,
    axisLabelVisible: false,
    title: '',
  })
  const markers = createSeriesMarkers(series, [], { autoScale: true })
  const update = () => {
    const points = calculateAdx(source.data().filter((bar) => 'close' in bar))
    const state = calculateAdxState(points)
    const latest = points.at(-1)
    series.setData(points)
    markers.setMarkers(
      latest && state
        ? [
            {
              time: latest.time,
              position: 'aboveBar',
              shape: 'circle',
              size: 0,
              color: '#475569',
              text: state,
            },
          ]
        : [],
    )
  }
  source.subscribeDataChanged(update)
  update()
  return {
    dispose: () => {
      source.unsubscribeDataChanged(update)
      markers.detach()
      chart.removeSeries(series)
    },
  }
}
