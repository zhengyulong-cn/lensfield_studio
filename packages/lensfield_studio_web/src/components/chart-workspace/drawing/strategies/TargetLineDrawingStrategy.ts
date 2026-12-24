import { LineDrawingStrategy } from './DrawingStrategy'
import { TARGET_BAND_COLORS, TARGET_RATIOS } from '../targetLine'
import { fillWithOpacity, resolveStyle } from '../styles'
import type { DrawingCoordinates, DrawingRenderContext } from './types'

export class TargetLineDrawingStrategy extends LineDrawingStrategy {
  readonly tool = 'target_line' as const

  draw(
    drawing: DrawingCoordinates,
    { context, horizontalPixelRatio, verticalPixelRatio }: DrawingRenderContext,
  ) {
    const left = Math.min(drawing.startX, drawing.endX)
    const width = Math.abs(drawing.endX - drawing.startX)
    if (width < 1) return
    const coordinate = (ratio: number) =>
      drawing.targetCoordinates?.[ratio] ?? drawing.startY + (drawing.endY - drawing.startY) * ratio
    const color = resolveStyle(drawing).borderColor
    context.save()
    for (let index = 0; index < TARGET_BAND_COLORS.length; index++) {
      const first = coordinate(index)
      const second = coordinate(index + 1)
      context.fillStyle = fillWithOpacity(TARGET_BAND_COLORS[index], 0.13)
      context.fillRect(
        left * horizontalPixelRatio,
        Math.min(first, second) * verticalPixelRatio,
        width * horizontalPixelRatio,
        Math.abs(second - first) * verticalPixelRatio,
      )
    }
    context.strokeStyle = color
    for (const ratio of TARGET_RATIOS) {
      context.setLineDash(ratio < 2 ? [] : [2 * horizontalPixelRatio, 2 * horizontalPixelRatio])
      context.beginPath()
      context.moveTo(left * horizontalPixelRatio, coordinate(ratio) * verticalPixelRatio)
      context.lineTo((left + width) * horizontalPixelRatio, coordinate(ratio) * verticalPixelRatio)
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
    for (const ratio of [...TARGET_RATIOS].sort(
      (first, second) => coordinate(first) - coordinate(second),
    )) {
      const y = coordinate(ratio)
      if (y - previousY < 14) continue
      const text =
        ratio === 0
          ? drawing.start.price.toFixed(2)
          : ratio === 1
            ? drawing.end.price.toFixed(2)
            : `${((ratio - 1) * 100).toFixed(2)}%`
      context.fillText(text, left + 4, y + 3, Math.max(0, width - 8))
      previousY = y
    }
    context.restore()
  }

  hitTest(drawing: DrawingCoordinates, x: number, y: number) {
    if (Math.hypot(x - drawing.startX, y - drawing.startY) <= 10) return { part: 'start' as const }
    if (Math.hypot(x - drawing.endX, y - drawing.endY) <= 10) return { part: 'end' as const }
    const third =
      drawing.targetCoordinates?.[3] ?? drawing.startY + 3 * (drawing.endY - drawing.startY)
    return x >= Math.min(drawing.startX, drawing.endX) &&
      x <= Math.max(drawing.startX, drawing.endX) &&
      y >= Math.min(drawing.startY, third) &&
      y <= Math.max(drawing.startY, third)
      ? { part: 'body' as const }
      : undefined
  }
}

export const targetLineDrawingStrategy = new TargetLineDrawingStrategy()
