import { createSeriesMarkers } from 'lightweight-charts'
import type {
  CandlestickData,
  IChartApi,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts'
import { calculateConfirmedPoints, calculateSegments } from './segment'
import { calculateDevelopingStructure } from './developing-structure'
import type { DevelopingStructureStatus } from './developing-structure'
import { calculateCandleSignals } from './candle-signals'
import { calculateStructures } from './structure'
import { drawStructureLabels } from './structure-chart'
import type { ConfirmedPoint, SegmentPivot } from './segment'
import type { StructureSignal } from './structure'
import type { IndicatorHandle } from './chart'

class SegmentPrimitive implements ISeriesPrimitive<Time> {
  private bars: CandlestickData<Time>[] = []
  private pivots: SegmentPivot[] = []
  private confirmedPoints: ConfirmedPoint[] = []
  private structures: StructureSignal[] = []
  private developing: DevelopingStructureStatus = { type: 'unavailable' }
  private requestUpdate?: () => void

  private chart: IChartApi
  private source: ISeriesApi<'Candlestick'>

  constructor(chart: IChartApi, source: ISeriesApi<'Candlestick'>) {
    this.chart = chart
    this.source = source
  }

  attached({ requestUpdate }: SeriesAttachedParameter<Time>) {
    this.requestUpdate = requestUpdate
  }
  detached() {
    this.requestUpdate = undefined
  }
  setData(
    bars: CandlestickData<Time>[],
    pivots: SegmentPivot[],
    confirmedPoints: ConfirmedPoint[],
  ) {
    this.bars = bars
    this.pivots = pivots
    this.confirmedPoints = confirmedPoints
    this.structures = calculateStructures(pivots)
    this.developing = calculateDevelopingStructure(bars, pivots)
    this.requestUpdate?.()
  }

  private view: IPrimitivePaneView = {
    zOrder: () => 'normal',
    renderer: () => ({
      draw: (target) =>
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          const x = (index: number) =>
            this.chart.timeScale().timeToCoordinate(this.bars[index].time)
          const y = (price: number) => this.source.priceToCoordinate(price)
          for (const pivot of this.pivots.slice(-500)) {
            if (pivot.upper === null || pivot.lower === null) continue
            const left = x(Math.max(0, pivot.index - 2))
            const right = x(pivot.index)
            const top = y(pivot.upper)
            const bottom = y(pivot.lower)
            if (left === null || right === null || top === null || bottom === null) continue
            context.fillStyle = pivot.kind === 1 ? 'rgba(0,128,0,0.15)' : 'rgba(255,0,0,0.15)'
            context.strokeStyle = pivot.kind === 1 ? 'rgba(0,128,0,0.65)' : 'rgba(255,0,0,0.65)'
            context.lineWidth = 1
            context.fillRect(left, top, right - left, bottom - top)
            context.strokeRect(left, top, right - left, bottom - top)
          }
          const points = this.pivots.slice(-501)
          const developing = this.developing.type === 'unavailable' ? null : this.developing.segment
          for (let i = 1; i < points.length; i++) {
            if (developing?.replacesLastSegment && i === points.length - 1) continue
            const from = points[i - 1]
            const to = points[i]
            const x1 = x(from.index)
            const x2 = x(to.index)
            const y1 = y(from.price)
            const y2 = y(to.price)
            if (x1 === null || x2 === null || y1 === null || y2 === null) continue
            context.strokeStyle = to.kind === 1 ? '#ff0000' : '#008000'
            context.lineWidth = 1
            context.beginPath()
            context.moveTo(x1, y1)
            context.lineTo(x2, y2)
            context.stroke()
          }
          if (developing) {
            const x1 = x(developing.from.index)
            const x2 = x(developing.to.index)
            const y1 = y(developing.from.price)
            const y2 = y(developing.to.price)
            if (x1 !== null && x2 !== null && y1 !== null && y2 !== null) {
              context.save()
              context.strokeStyle =
                developing.to.price >= developing.from.price ? '#dc2626' : '#16803c'
              context.lineWidth = 1
              context.setLineDash([5, 4])
              context.beginPath()
              context.moveTo(x1, y1)
              context.lineTo(x2, y2)
              context.stroke()
              context.restore()
            }
          }
          context.font = '12px system-ui, sans-serif'
          context.textAlign = 'center'
          for (const pivot of this.confirmedPoints) {
            const px = x(pivot.index)
            const py = y(pivot.price)
            if (px === null || py === null) continue
            context.fillStyle = '#000000'
            context.textBaseline = pivot.kind === 1 ? 'bottom' : 'top'
            context.fillText(pivot.kind === 1 ? 'H' : 'L', px, py + (pivot.kind === 1 ? -5 : 5))
          }
          drawStructureLabels(
            context,
            this.chart,
            this.source,
            this.bars,
            this.structures,
            mediaSize.width,
          )
        }),
    }),
  }
  paneViews() {
    return [this.view]
  }
}

/** Attach the segment overlay and update it whenever the source K-line data changes. */
export function applySegmentIndicator(
  chart: IChartApi,
  source: ISeriesApi<'Candlestick'>,
  mode: 'segment' | 'signals',
): IndicatorHandle {
  const primitive = mode === 'segment' ? new SegmentPrimitive(chart, source) : null
  const markerPlugin = mode === 'signals' ? createSeriesMarkers(source, []) : null
  if (primitive) source.attachPrimitive(primitive)
  const update = () => {
    const bars = source.data().filter((bar) => 'close' in bar)
    if (primitive) {
      const confirmedPoints = calculateConfirmedPoints(bars)
      primitive.setData(bars, calculateSegments(bars, confirmedPoints), confirmedPoints)
    }
    if (markerPlugin) markerPlugin.setMarkers(calculateCandleSignals(bars))
  }
  source.subscribeDataChanged(update)
  update()
  return {
    dispose: () => {
      source.unsubscribeDataChanged(update)
      if (primitive) source.detachPrimitive(primitive)
      markerPlugin?.detach()
    },
  }
}
