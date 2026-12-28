import { useEffect, useRef, type RefObject } from 'react'
import type { IChartApi, ISeriesApi } from 'lightweight-charts'
import type { KlineChartData } from '../chart'
import { DrawingPrimitive } from './primitive'
import { useDrawings, visibleDrawings, type StoredDrawing } from './context'
import type {
  DrawingCoordinates,
  DrawingHitPart,
  DrawingPoint,
  TwoPointDrawing,
} from './strategies/types'

type Drag = {
  original: DrawingCoordinates
  origin: { x: number; y: number }
  part: DrawingHitPart
  preview?: TwoPointDrawing
}

export function useDrawing(
  chartRef: RefObject<IChartApi | null>,
  seriesRef: RefObject<ISeriesApi<'Candlestick'> | null>,
  containerRef: RefObject<HTMLDivElement | null>,
  barsRef: RefObject<KlineChartData[]>,
  symbol: string,
  period: number,
  blocked: boolean,
) {
  const state = useDrawings()
  const drawingBlocked = blocked || !state.readySymbols.includes(symbol)
  const latest = useRef(state)
  useEffect(() => {
    latest.current = state
  }, [state])
  const primitiveRef = useRef<DrawingPrimitive | null>(null)
  const startRef = useRef<DrawingPoint | null>(null)
  const pointsRef = useRef<DrawingPoint[]>([])
  const previewRef = useRef<TwoPointDrawing | undefined>(undefined)
  const dragRef = useRef<Drag | null>(null)

  useEffect(() => {
    const chart = chartRef.current
    const series = seriesRef.current
    const container = containerRef.current
    if (!chart || !series || !container) return
    const primitive = new DrawingPrimitive(() => barsRef.current, period)
    const seriesIsAttached = () => seriesRef.current === series
    primitiveRef.current = primitive
    series.attachPrimitive(primitive)
    const render = () =>
      primitive.set(
        visibleDrawings(latest.current.drawings, symbol, period),
        latest.current.selected,
        previewRef.current,
      )
    const coordinate = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }
    const stop = (event: Event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const reset = () => {
      startRef.current = null
      pointsRef.current = []
      previewRef.current = undefined
      dragRef.current = null
      render()
    }
    const down = (event: PointerEvent) => {
      if (drawingBlocked || event.button !== 0) return
      const position = coordinate(event)
      const point = primitive.pointAt(position.x, position.y)
      if (!point) return
      const current = latest.current
      if (current.tool) {
        stop(event)
        if (current.tool === 'polyline') {
          pointsRef.current = [...pointsRef.current, point]
          previewRef.current = {
            ...primitive.create('polyline', 'preview', pointsRef.current[0], point),
            points: pointsRef.current,
          }
          render()
        } else if (!startRef.current) {
          if (
            current.tool === 'arrow_up' ||
            current.tool === 'arrow_down' ||
            current.tool === 'text'
          ) {
            const item = primitive.create(current.tool, crypto.randomUUID(), point, point)
            current.add({ ...item, symbol, period, crossPeriod: current.crossPeriod })
            current.setSelected(item.id)
            current.setTool(null)
          } else {
            startRef.current = point
            previewRef.current = primitive.create(current.tool, 'preview', point, point)
            render()
          }
        } else {
          const item = primitive.create(current.tool, crypto.randomUUID(), startRef.current, point)
          current.add({ ...item, symbol, period, crossPeriod: current.crossPeriod })
          current.setSelected(item.id)
          current.setTool(null)
          reset()
        }
        return
      }
      const hit = primitive.hit(position.x, position.y)
      if (!hit) {
        current.setSelected(null)
        return
      }
      stop(event)
      current.setSelected(hit.drawing.id)
      dragRef.current = { original: hit.drawing, origin: position, part: hit.part }
      container.setPointerCapture(event.pointerId)
    }
    const move = (event: PointerEvent) => {
      if (drawingBlocked) return
      const position = coordinate(event)
      const current = latest.current
      if (dragRef.current) {
        stop(event)
        const drag = dragRef.current
        const update = primitive.drag(drag.original, drag.part, drag.origin, position)
        if (update) {
          drag.preview = { ...drag.original, ...update }
          previewRef.current = drag.preview
          primitive.set(
            visibleDrawings(current.drawings, symbol, period).filter(
              (item) => item.id !== drag.original.id,
            ),
            drag.original.id,
            drag.preview,
          )
        }
      } else if (current.tool) {
        container.style.cursor = 'crosshair'
        const point = primitive.pointAt(position.x, position.y)
        if (point && current.tool === 'polyline' && pointsRef.current.length) {
          previewRef.current = {
            ...primitive.create('polyline', 'preview', pointsRef.current[0], point),
            points: [...pointsRef.current, point],
          }
          render()
        } else if (point && startRef.current) {
          previewRef.current = primitive.create(current.tool, 'preview', startRef.current, point)
          render()
        }
      } else {
        const hit = primitive.hit(position.x, position.y)
        container.style.cursor = hit ? primitive.cursor(hit.drawing, hit.part) : ''
      }
    }
    const up = (event: PointerEvent) => {
      if (!dragRef.current) return
      stop(event)
      const { original, preview } = dragRef.current
      if (preview)
        latest.current.update(original.id, {
          start: preview.start,
          end: preview.end,
          positionLevels: preview.positionLevels,
          points: preview.points,
        })
      if (container.hasPointerCapture(event.pointerId))
        container.releasePointerCapture(event.pointerId)
      reset()
    }
    const cancel = (event: PointerEvent) => {
      if (dragRef.current) {
        stop(event)
        reset()
      }
    }
    const contextMenu = (event: MouseEvent) => {
      if (latest.current.tool || dragRef.current) {
        stop(event)
        reset()
        latest.current.setTool(null)
      }
    }
    const doubleClick = (event: MouseEvent) => {
      if (latest.current.tool !== 'polyline') return
      stop(event)
      const points = pointsRef.current
      if (points.length < 2) return
      const completed = [...points.slice(0, -2), points[points.length - 1]]
      if (completed.length < 2) {
        pointsRef.current = completed
        return
      }
      const item = {
        ...primitive.create(
          'polyline',
          crypto.randomUUID(),
          completed[0],
          completed[completed.length - 1],
        ),
        points: completed,
      }
      const current = latest.current
      current.add({ ...item, symbol, period, crossPeriod: current.crossPeriod })
      current.setSelected(item.id)
      current.setTool(null)
      reset()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && (latest.current.tool || dragRef.current)) {
        reset()
        latest.current.setTool(null)
      }
      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        latest.current.selected &&
        !drawingBlocked &&
        !(
          event.target instanceof HTMLElement &&
          (event.target.isContentEditable ||
            ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName))
        )
      ) {
        const selected = visibleDrawings(latest.current.drawings, symbol, period).find(
          (item) => item.id === latest.current.selected,
        )
        if (selected) {
          event.preventDefault()
          latest.current.remove(selected.id)
        }
      }
    }
    container.addEventListener('pointerdown', down, true)
    container.addEventListener('pointermove', move, true)
    container.addEventListener('pointerup', up, true)
    container.addEventListener('pointercancel', cancel, true)
    container.addEventListener('contextmenu', contextMenu, true)
    container.addEventListener('dblclick', doubleClick, true)
    window.addEventListener('keydown', key)
    render()
    return () => {
      container.removeEventListener('pointerdown', down, true)
      container.removeEventListener('pointermove', move, true)
      container.removeEventListener('pointerup', up, true)
      container.removeEventListener('pointercancel', cancel, true)
      container.removeEventListener('contextmenu', contextMenu, true)
      container.removeEventListener('dblclick', doubleClick, true)
      window.removeEventListener('keydown', key)
      container.style.cursor = ''
      startRef.current = null
      pointsRef.current = []
      previewRef.current = undefined
      dragRef.current = null
      if (seriesIsAttached()) series.detachPrimitive(primitive)
      primitiveRef.current = null
    }
  }, [symbol, period, drawingBlocked, chartRef, seriesRef, containerRef, barsRef])

  useEffect(() => {
    startRef.current = null
    pointsRef.current = []
    previewRef.current = undefined
  }, [state.tool, symbol, period])

  useEffect(() => {
    const items: StoredDrawing[] = visibleDrawings(state.drawings, symbol, period)
    primitiveRef.current?.set(items, state.selected, previewRef.current)
  }, [state.drawings, state.selected, state.tool, symbol, period])
}
