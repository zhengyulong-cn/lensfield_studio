import { DrawingStrategy } from './DrawingStrategy'
import type {
  DrawingCoordinates,
  DrawingDragContext,
  DrawingHitPart,
  DrawingRenderContext,
} from './types'

export class PolylineDrawingStrategy extends DrawingStrategy {
  readonly tool = 'polyline' as const

  draw(
    drawing: DrawingCoordinates,
    { context, horizontalPixelRatio, verticalPixelRatio }: DrawingRenderContext,
  ) {
    const points = drawing.pointCoordinates ?? []
    if (points.length < 2) return
    context.beginPath()
    context.moveTo(points[0].x * horizontalPixelRatio, points[0].y * verticalPixelRatio)
    for (const point of points.slice(1)) {
      context.lineTo(point.x * horizontalPixelRatio, point.y * verticalPixelRatio)
    }
    context.stroke()
  }

  drawSelection(
    drawing: DrawingCoordinates,
    { context, horizontalPixelRatio, verticalPixelRatio }: DrawingRenderContext,
  ) {
    context.fillStyle = '#ffffff'
    context.strokeStyle = '#2563eb'
    for (const point of drawing.pointCoordinates ?? []) {
      context.beginPath()
      context.arc(
        point.x * horizontalPixelRatio,
        point.y * verticalPixelRatio,
        5 * horizontalPixelRatio,
        0,
        Math.PI * 2,
      )
      context.fill()
      context.stroke()
    }
  }

  hitTest(drawing: DrawingCoordinates, x: number, y: number) {
    const points = drawing.pointCoordinates ?? []
    for (let index = points.length - 1; index >= 0; index--) {
      if (Math.hypot(x - points[index].x, y - points[index].y) <= 10) {
        return { part: `point:${index}` as const }
      }
    }
    for (let index = 1; index < points.length; index++) {
      const start = points[index - 1]
      const end = points[index]
      const deltaX = end.x - start.x
      const deltaY = end.y - start.y
      const lengthSquared = deltaX ** 2 + deltaY ** 2
      const position = lengthSquared
        ? Math.max(
            0,
            Math.min(1, ((x - start.x) * deltaX + (y - start.y) * deltaY) / lengthSquared),
          )
        : 0
      if (Math.hypot(x - start.x - position * deltaX, y - start.y - position * deltaY) <= 7) {
        return { part: 'body' as const }
      }
    }
    return undefined
  }

  cursor(part: DrawingHitPart) {
    return part.startsWith('point:') ? 'nwse-resize' : 'move'
  }

  updateForDrag(context: DrawingDragContext) {
    const points = context.original.points
    const coordinates = context.originalCoordinates.pointCoordinates
    if (!points || !coordinates) return undefined
    let next
    if (context.part.startsWith('point:')) {
      const index = Number(context.part.slice(6))
      if (!Number.isInteger(index) || index < 0 || index >= points.length) return undefined
      next = points.map((point, pointIndex) => (pointIndex === index ? context.current : point))
    } else {
      const deltaX = context.currentCoordinate.x - context.originCoordinate.x
      const deltaY = context.currentCoordinate.y - context.originCoordinate.y
      const moved = coordinates.map((point) =>
        context.pointAtCoordinate(point.x + deltaX, point.y + deltaY),
      )
      if (moved.some((point) => !point)) return undefined
      next = moved as typeof points
    }
    return { points: next, start: next[0], end: next[next.length - 1] }
  }
}

export const polylineDrawingStrategy = new PolylineDrawingStrategy()
