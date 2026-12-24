import { LineDrawingStrategy } from './DrawingStrategy'
import { fibonacciPrice, FIBONACCI_BANDS, FIBONACCI_LEVELS } from '../fibonacci'
import { fillWithOpacity, resolveStyle } from '../styles'
import type { DrawingCoordinates, DrawingRenderContext } from './types'

export class FibonacciDrawingStrategy extends LineDrawingStrategy {
  readonly tool = 'fibonacci' as const

  draw(drawing: DrawingCoordinates, render: DrawingRenderContext) {
    const { context, horizontalPixelRatio, verticalPixelRatio } = render
    const left = Math.min(drawing.startX, drawing.endX)
    const right = Math.max(drawing.startX, drawing.endX)
    const width = right - left
    if (width < 1) return
    const coordinate = (ratio: number) =>
      drawing.fibonacciCoordinates?.[ratio] ??
      drawing.startY + (drawing.endY - drawing.startY) * ratio
    const color = resolveStyle(drawing).borderColor
    context.save()
    for (const band of FIBONACCI_BANDS) {
      const first = coordinate(band.from)
      const second = coordinate(band.to)
      context.fillStyle = fillWithOpacity(band.color, 0.13)
      context.fillRect(
        left * horizontalPixelRatio,
        Math.min(first, second) * verticalPixelRatio,
        width * horizontalPixelRatio,
        Math.abs(second - first) * verticalPixelRatio,
      )
    }
    context.strokeStyle = color
    for (const ratio of FIBONACCI_LEVELS) {
      const y = coordinate(ratio) * verticalPixelRatio
      context.setLineDash(
        ratio === 0 || ratio === 1 ? [] : [2 * horizontalPixelRatio, 2 * horizontalPixelRatio],
      )
      context.beginPath()
      context.moveTo(left * horizontalPixelRatio, y)
      context.lineTo(right * horizontalPixelRatio, y)
      context.stroke()
    }
    context.restore()

    context.save()
    context.scale(horizontalPixelRatio, verticalPixelRatio)
    context.font = '500 12px Inter, ui-sans-serif, system-ui, sans-serif'
    context.textAlign = 'left'
    context.textBaseline = 'top'
    context.fillStyle = color
    let previousY = -Infinity
    for (const ratio of [...FIBONACCI_LEVELS].sort(
      (first, second) => coordinate(first) - coordinate(second),
    )) {
      const y = coordinate(ratio)
      if (y - previousY < 14) continue
      const price = fibonacciPrice(drawing.start.price, drawing.end.price, ratio)
      const text = `${ratio.toFixed(3)} (${price.toFixed(2)})`
      context.fillText(text, left + 4, y + 3, Math.max(0, width - 8))
      previousY = y
    }
    context.restore()
  }

  hitTest(drawing: DrawingCoordinates, x: number, y: number) {
    if (Math.hypot(x - drawing.startX, y - drawing.startY) <= 10) return { part: 'start' as const }
    if (Math.hypot(x - drawing.endX, y - drawing.endY) <= 10) return { part: 'end' as const }
    const left = Math.min(drawing.startX, drawing.endX)
    const right = Math.max(drawing.startX, drawing.endX)
    const top = Math.min(drawing.startY, drawing.endY)
    const bottom = Math.max(drawing.startY, drawing.endY)
    return x >= left && x <= right && y >= top && y <= bottom
      ? { part: 'body' as const }
      : undefined
  }
}

export const fibonacciDrawingStrategy = new FibonacciDrawingStrategy()
