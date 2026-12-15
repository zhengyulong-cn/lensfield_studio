import { HistogramSeries, LineSeries } from 'lightweight-charts'
import type { IChartApi, ISeriesApi } from 'lightweight-charts'
import { indicators } from './index'
import type { IndicatorLine } from './index'
import { applySegmentIndicator } from './segment/segment-chart'
import { applyCandleSignalsIndicator } from './candle-signals'
import { applyVolumeIndicator } from './volume'
import { applyAdxIndicator } from './adx'

export type IndicatorHandle = {
  dispose: () => void
}

/** Attach a calculated line to a source series and keep it in sync with setData/update. */
export function applyIndicatorLine(
  chart: IChartApi,
  source: ISeriesApi<'Candlestick'>,
  line: IndicatorLine,
  paneIndex = 0,
): IndicatorHandle {
  const series =
    line.type === 'histogram'
      ? chart.addSeries(
          HistogramSeries,
          {
            color: line.color,
            priceLineVisible: false,
            lastValueVisible: false,
          },
          paneIndex,
        )
      : chart.addSeries(
          LineSeries,
          {
            color: line.color,
            lineWidth: 1,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
          },
          paneIndex,
        )
  const update = () => series.setData(line.calculate(source.data().filter((bar) => 'close' in bar)))
  source.subscribeDataChanged(update)
  update()
  return {
    dispose: () => {
      source.unsubscribeDataChanged(update)
      chart.removeSeries(series)
    },
  }
}

export type IndicatorHandles = Map<string, IndicatorHandle>

/** Attach enabled lines once and dispose disabled lines, without re-subscribing on data updates. */
export function updateIndicators(
  chart: IChartApi,
  source: ISeriesApi<'Candlestick'>,
  handles: IndicatorHandles,
  enabled: string[],
) {
  const active = new Set(enabled)
  for (const [id, handle] of handles) {
    if (!active.has(id)) {
      handle.dispose()
      handles.delete(id)
    }
  }
  for (const indicator of indicators) {
    if (!active.has(indicator.id) || handles.has(indicator.id)) continue
    if (indicator.kind === 'segment') {
      handles.set(indicator.id, applySegmentIndicator(chart, source))
      continue
    }
    if (indicator.kind === 'signals') {
      handles.set(indicator.id, applyCandleSignalsIndicator(source))
      continue
    }
    if (indicator.kind === 'volume') {
      handles.set(indicator.id, applyVolumeIndicator(chart, source))
      continue
    }
    const paneIndex = indicator.placement === 'pane' ? chart.panes().length : 0
    if (indicator.kind === 'adx') {
      handles.set(indicator.id, applyAdxIndicator(chart, source, paneIndex))
      chart.panes()[0].setStretchFactor(3)
      chart.panes()[paneIndex].setStretchFactor(1)
      continue
    }
    const lines = indicator.lines.map((line) => applyIndicatorLine(chart, source, line, paneIndex))
    if (indicator.placement === 'pane') {
      chart.panes()[0].setStretchFactor(3)
      chart.panes()[paneIndex].setStretchFactor(1)
    }
    handles.set(indicator.id, { dispose: () => lines.forEach((line) => line.dispose()) })
  }
}
