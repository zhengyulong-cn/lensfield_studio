import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts'
import { DrawingStrategyRegistry } from './strategies/drawingStrategyRegistry'
import type {
  DrawingCoordinates,
  DrawingHitPart,
  DrawingPoint,
  TwoPointDrawing,
} from './strategies/types'
import type { KlineChartData } from '../chart'
import {
  coordinateAtLogical,
  logicalAtCoordinate,
  logicalAtTime,
  timeAtLogical,
} from './timeMapping'
import { resolveStyle } from './styles'
import { fibonacciPrice, FIBONACCI_LEVELS } from './fibonacci'
import { targetPrice, TARGET_RATIOS } from './targetLine'
import { drawDrawingLabels, type DrawingLabel } from './label'

export class DrawingPrimitive implements ISeriesPrimitive<Time> {
  private chart?: IChartApi
  private series?: ISeriesApi<'Candlestick'>
  private requestUpdate?: () => void
  private items: TwoPointDrawing[] = []
  private selected: string | null = null
  private preview?: TwoPointDrawing
  private coordinates: DrawingCoordinates[] = []
  private registry: DrawingStrategyRegistry

  private readonly getBars: () => KlineChartData[]
  private readonly period: number
  constructor(getBars: () => KlineChartData[], period: number) {
    this.getBars = getBars
    this.period = period
    this.registry = new DrawingStrategyRegistry(() =>
      getBars().map((bar) => ({
        ...bar,
        volume: bar.volume ?? 0,
      })),
    )
  }

  attached({ chart, series, requestUpdate }: SeriesAttachedParameter<Time, 'Candlestick'>) {
    this.chart = chart
    this.series = series
    this.requestUpdate = requestUpdate
  }

  detached() {
    this.chart = undefined
    this.series = undefined
    this.requestUpdate = undefined
  }

  pointAt(x: number, y: number): DrawingPoint | undefined {
    if (
      !this.chart ||
      !this.series ||
      x < 0 ||
      x >= this.chart.timeScale().width() ||
      y < 0 ||
      y >= this.chart.paneSize(0).height
    )
      return undefined
    const logical = logicalAtCoordinate(this.chart.timeScale(), x)
    const price = this.series.coordinateToPrice(y)
    if (logical === null || price === null) return undefined
    const time = timeAtLogical(this.getBars(), logical, this.period)
    return time === undefined ? undefined : { time, price }
  }

  private coordinate(item: TwoPointDrawing): DrawingCoordinates | undefined {
    if (!this.chart || !this.series) return undefined
    const startIndex = logicalAtTime(this.getBars(), item.start.time, this.period)
    const endIndex = logicalAtTime(this.getBars(), item.end.time, this.period)
    if (startIndex === null || endIndex === null) return undefined
    const startX = coordinateAtLogical(this.chart.timeScale(), startIndex)
    const endX = coordinateAtLogical(this.chart.timeScale(), endIndex)
    const startY = this.series.priceToCoordinate(item.start.price)
    const endY = this.series.priceToCoordinate(item.end.price)
    const lowerY =
      item.positionLevels && this.series.priceToCoordinate(item.positionLevels.lowerPrice)
    const upperY =
      item.positionLevels && this.series.priceToCoordinate(item.positionLevels.upperPrice)
    const fibonacciCoordinates =
      item.tool === 'fibonacci'
        ? Object.fromEntries(
            FIBONACCI_LEVELS.map((ratio) => [
              ratio,
              this.series!.priceToCoordinate(
                fibonacciPrice(item.start.price, item.end.price, ratio),
              ),
            ]),
          )
        : undefined
    const targetCoordinates =
      item.tool === 'target_line'
        ? Object.fromEntries(
            TARGET_RATIOS.map((ratio) => [
              ratio,
              this.series!.priceToCoordinate(targetPrice(item.start.price, item.end.price, ratio)),
            ]),
          )
        : undefined
    const pointCoordinates = item.points?.map((point) => {
      const index = logicalAtTime(this.getBars(), point.time, this.period)
      if (index === null) return undefined
      const x = coordinateAtLogical(this.chart!.timeScale(), index)
      const y = this.series!.priceToCoordinate(point.price)
      return x === null || y === null ? undefined : { x, y }
    })
    if (
      startX === null ||
      endX === null ||
      startY === null ||
      endY === null ||
      lowerY === null ||
      upperY === null ||
      (fibonacciCoordinates &&
        Object.values(fibonacciCoordinates).some((value) => value === null)) ||
      (targetCoordinates && Object.values(targetCoordinates).some((value) => value === null)) ||
      pointCoordinates?.some((point) => !point)
    )
      return undefined
    return {
      ...item,
      startX,
      endX,
      startY,
      endY,
      lowerY,
      upperY,
      fibonacciCoordinates: fibonacciCoordinates as Record<number, number> | undefined,
      targetCoordinates: targetCoordinates as Record<number, number> | undefined,
      pointCoordinates: pointCoordinates as { x: number; y: number }[] | undefined,
    }
  }

  set(items: TwoPointDrawing[], selected: string | null, preview?: TwoPointDrawing) {
    this.items = items
    this.selected = selected
    this.preview = preview
    this.updateAllViews()
    this.requestUpdate?.()
  }

  updateAllViews() {
    this.coordinates = [...this.items, ...(this.preview ? [this.preview] : [])].flatMap((item) => {
      const result = this.coordinate(item)
      return result ? [result] : []
    })
  }

  hit(x: number, y: number) {
    this.updateAllViews()
    for (const drawing of [...this.coordinates].reverse()) {
      const strategy = this.registry.get(drawing.tool)
      const hit = strategy?.hitTest?.(drawing, x, y)
      if (hit) return { drawing, part: hit.part }
    }
  }

  create(tool: TwoPointDrawing['tool'], id: string, start: DrawingPoint, end: DrawingPoint) {
    return this.registry.get(tool)!.create(id, start, end)
  }

  drag(
    original: DrawingCoordinates,
    part: DrawingHitPart,
    origin: { x: number; y: number },
    coordinate: { x: number; y: number },
  ) {
    const current = this.pointAt(coordinate.x, coordinate.y)
    if (!current) return undefined
    return this.registry.get(original.tool)?.updateForDrag?.({
      current,
      currentCoordinate: coordinate,
      originCoordinate: origin,
      original,
      originalCoordinates: original,
      part,
      pointAtCoordinate: (x, y) => this.pointAt(x, y),
    })
  }

  cursor(drawing: TwoPointDrawing, part: DrawingHitPart) {
    return this.registry.get(drawing.tool)?.cursor?.(part) ?? 'default'
  }

  paneViews(): IPrimitivePaneView[] {
    return [
      {
        renderer: (): IPrimitivePaneRenderer => ({
          draw: (target) =>
            target.useBitmapCoordinateSpace((scope) => {
              const { context, horizontalPixelRatio, verticalPixelRatio } = scope
              const labels: DrawingLabel[] = []
              for (const drawing of this.coordinates) {
                const strategy = this.registry.get(drawing.tool)
                if (!strategy) continue
                const style = resolveStyle(drawing)
                context.save()
                context.strokeStyle = style.borderColor
                context.fillStyle = style.borderColor
                context.lineWidth = style.borderWidth * verticalPixelRatio
                context.lineCap = 'round'
                context.lineJoin = 'round'
                const drawingLabels: DrawingLabel[] = []
                strategy.draw(drawing, {
                  context,
                  horizontalPixelRatio,
                  verticalPixelRatio,
                  labels: drawingLabels,
                })
                labels.push(
                  ...drawingLabels.map((label) => ({
                    ...label,
                    priority: drawing.id === this.selected,
                  })),
                )
                if (drawing.id === this.selected)
                  strategy.drawSelection?.(drawing, {
                    context,
                    horizontalPixelRatio,
                    verticalPixelRatio,
                  })
                context.restore()
              }
              drawDrawingLabels({ context, horizontalPixelRatio, verticalPixelRatio }, labels)
            }),
        }),
      },
    ]
  }
}
