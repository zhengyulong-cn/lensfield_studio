import { resolveStyle } from '../styles.ts'
import { DrawingStrategy } from './DrawingStrategy.ts'
import type {
  DrawingCoordinates,
  DrawingDragContext,
  DrawingPoint,
  DrawingRenderContext,
  TwoPointDrawing,
} from './types'

const DEFAULT_TEXT = '文本'
const DEFAULT_FONT_SIZE = 14
const FONT = 'system-ui, sans-serif'
let measuringContext: CanvasRenderingContext2D | null | undefined

function textLayout(drawing: DrawingCoordinates) {
  const text = drawing.text || DEFAULT_TEXT
  const fontSize = Math.max(10, Math.min(48, drawing.fontSize ?? DEFAULT_FONT_SIZE))
  const context = (measuringContext ??= document.createElement('canvas').getContext('2d'))
  if (context) context.font = `${fontSize}px ${FONT}`
  const width = context?.measureText(text).width ?? text.length * fontSize
  return { text, fontSize, width }
}

export class TextDrawingStrategy extends DrawingStrategy {
  readonly tool = 'text' as const

  create(id: string, start: DrawingPoint): TwoPointDrawing {
    return {
      id,
      start,
      end: start,
      tool: this.tool,
      text: DEFAULT_TEXT,
      fontSize: DEFAULT_FONT_SIZE,
    }
  }

  draw(
    drawing: DrawingCoordinates,
    { context, horizontalPixelRatio, verticalPixelRatio }: DrawingRenderContext,
  ) {
    const { text, fontSize } = textLayout(drawing)
    context.save()
    context.scale(horizontalPixelRatio, verticalPixelRatio)
    context.font = `${fontSize}px ${FONT}`
    context.fillStyle = resolveStyle(drawing).borderColor
    context.textAlign = 'left'
    context.textBaseline = 'middle'
    context.fillText(text, drawing.startX, drawing.startY)
    context.restore()
  }

  drawSelection(
    drawing: DrawingCoordinates,
    { context, horizontalPixelRatio, verticalPixelRatio }: DrawingRenderContext,
  ) {
    const { width, fontSize } = textLayout(drawing)
    context.save()
    context.scale(horizontalPixelRatio, verticalPixelRatio)
    context.strokeStyle = '#2563eb'
    context.lineWidth = 1
    context.setLineDash([3, 3])
    context.strokeRect(
      drawing.startX - 4,
      drawing.startY - fontSize / 2 - 4,
      width + 8,
      fontSize + 8,
    )
    context.restore()
  }

  hitTest(drawing: DrawingCoordinates, x: number, y: number) {
    const { width, fontSize } = textLayout(drawing)
    return x >= drawing.startX - 4 &&
      x <= drawing.startX + width + 4 &&
      y >= drawing.startY - fontSize / 2 - 4 &&
      y <= drawing.startY + fontSize / 2 + 4
      ? { part: 'body' as const }
      : undefined
  }

  cursor() {
    return 'move'
  }

  updateForDrag(context: DrawingDragContext) {
    return this.moveForDrag(context)
  }
}

export const textDrawingStrategy = new TextDrawingStrategy()
