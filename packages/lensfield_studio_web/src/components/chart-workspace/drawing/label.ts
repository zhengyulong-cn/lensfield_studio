import type { DrawingRenderContext } from './strategies/types'

export type DrawingLabel = {
  lines: string[]
  x: number
  y: number
  accent: string
  anchor?: 'top' | 'bottom' | 'center'
  priority?: boolean
}

type Bounds = { left: number; top: number; right: number; bottom: number }

function textColor(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return '#ffffff'
  const red = parseInt(color.slice(1, 3), 16)
  const green = parseInt(color.slice(3, 5), 16)
  const blue = parseInt(color.slice(5, 7), 16)
  return (red * 299 + green * 587 + blue * 114) / 1000 > 165 ? '#0f172a' : '#ffffff'
}

export function drawDrawingLabel(render: DrawingRenderContext, label: DrawingLabel) {
  if (render.labels) render.labels.push(label)
  else drawDrawingLabels(render, [label])
}

export function drawDrawingLabels(
  { context, horizontalPixelRatio, verticalPixelRatio }: DrawingRenderContext,
  labels: DrawingLabel[],
) {
  const canvasWidth = context.canvas.width / horizontalPixelRatio
  const canvasHeight = context.canvas.height / verticalPixelRatio
  const occupied: Bounds[] = []
  context.save()
  context.scale(horizontalPixelRatio, verticalPixelRatio)
  context.font = '500 12px Inter, ui-sans-serif, system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  for (const label of [...labels].sort(
    (first, second) => Number(!!second.priority) - Number(!!first.priority),
  )) {
    if (label.x < 0 || label.x > canvasWidth || label.y < 0 || label.y > canvasHeight) continue
    const lineHeight = 16
    const width = Math.max(...label.lines.map((line) => context.measureText(line).width)) + 12
    const height = label.lines.length * lineHeight + 6
    const top =
      label.anchor === 'top'
        ? label.y
        : label.anchor === 'bottom'
          ? label.y - height
          : label.y - height / 2
    const preferred = label.x - width / 2
    const positions = [preferred, label.x + 5, label.x - width - 5]
    const left = positions.find((candidate) => {
      const bounds = { left: candidate, top, right: candidate + width, bottom: top + height }
      return (
        bounds.left >= 0 &&
        bounds.right <= canvasWidth &&
        bounds.top >= 0 &&
        bounds.bottom <= canvasHeight &&
        !occupied.some(
          (other) =>
            bounds.left < other.right + 2 &&
            bounds.right + 2 > other.left &&
            bounds.top < other.bottom + 2 &&
            bounds.bottom + 2 > other.top,
        )
      )
    })
    if (left === undefined) continue
    occupied.push({ left, top, right: left + width, bottom: top + height })
    context.fillStyle = label.accent
    context.beginPath()
    context.roundRect(left, top, width, height, 3)
    context.fill()
    context.fillStyle = textColor(label.accent)
    label.lines.forEach((line, index) =>
      context.fillText(line, left + width / 2, top + 3 + lineHeight * (index + 0.5)),
    )
  }
  context.restore()
}
