import type { CandlestickData, IChartApi, ISeriesApi, Time } from 'lightweight-charts'
import { formatStructureLabel } from './structure'
import type { StructureSignal } from './structure'

/** Draw compact structure labels alongside the existing H/L labels. */
export function drawStructureLabels(
  context: CanvasRenderingContext2D,
  chart: IChartApi,
  source: ISeriesApi<'Candlestick'>,
  bars: CandlestickData<Time>[],
  signals: StructureSignal[],
  width: number,
) {
  context.save()
  context.font = '10px system-ui, sans-serif'
  context.textAlign = 'left'
  for (const signal of signals) {
    const px = chart.timeScale().timeToCoordinate(bars[signal.index].time)
    const py = source.priceToCoordinate(signal.price)
    if (px === null || py === null || px < 0 || px > width) continue
    const text = formatStructureLabel(signal)
    const x = Math.max(0, Math.min(px + 8, width - context.measureText(text).width))
    context.fillStyle =
      signal.pattern === 5 || signal.pattern === 7
        ? '#c65d00'
        : signal.kind === -1
          ? '#b91c1c'
          : '#15803d'
    context.textBaseline = signal.kind === 1 ? 'bottom' : 'top'
    context.fillText(text, x, py + (signal.kind === 1 ? -5 : 5))
  }
  context.restore()
}
