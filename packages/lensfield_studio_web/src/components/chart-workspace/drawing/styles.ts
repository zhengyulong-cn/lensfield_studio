import type { DrawingStyle, TwoPointDrawing } from './strategies/types'

export function defaultStyle(drawing: TwoPointDrawing): Required<DrawingStyle> {
  if (drawing.tool === 'target_line') {
    return {
      borderColor: '#0284c7',
      fillColor: '#d97706',
      secondaryFillColor: '#2563eb',
      borderWidth: 1,
    }
  }
  if (drawing.tool === 'fibonacci') {
    return {
      borderColor: '#a16207',
      fillColor: '#d97706',
      secondaryFillColor: '#16a34a',
      borderWidth: 1,
    }
  }
  if (drawing.tool === 'long_position' || drawing.tool === 'short_position') {
    return {
      borderColor: '#64748b',
      fillColor: '#dc2626',
      secondaryFillColor: '#16a34a',
      borderWidth: 1,
    }
  }
  if (drawing.tool === 'measure') {
    const up = drawing.end.price >= drawing.start.price
    return {
      borderColor: up ? '#f43f5e' : '#0d9488',
      fillColor: up ? '#dc2626' : '#16a34a',
      secondaryFillColor: '#16a34a',
      borderWidth: 1,
    }
  }
  if (drawing.tool === 'arrow_up' || drawing.tool === 'arrow_down') {
    return {
      borderColor: '#00aaff',
      fillColor: '#00aaff',
      secondaryFillColor: '#16a34a',
      borderWidth: 1,
    }
  }
  return {
    borderColor: '#2563eb',
    fillColor: '#2563eb',
    secondaryFillColor: '#16a34a',
    borderWidth: 2,
  }
}

export function resolveStyle(drawing: TwoPointDrawing): Required<DrawingStyle> {
  return { ...defaultStyle(drawing), ...drawing.style }
}

export function fillWithOpacity(color: string, opacity: number) {
  return /^#[0-9a-f]{6}$/i.test(color)
    ? `${color}${Math.round(opacity * 255)
        .toString(16)
        .padStart(2, '0')}`
    : color
}
