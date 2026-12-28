import assert from 'node:assert/strict'
import { test } from 'node:test'
import { textDrawingStrategy } from '../src/components/chart-workspace/drawing/strategies/TextDrawingStrategy.ts'

test('文本绘图支持设置文字、字号和颜色，并可命中和移动', () => {
  const previousDocument = globalThis.document
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ measureText: (text) => ({ width: text.length * 20 }) }),
    }),
  }
  try {
    const point = { time: 1000, price: 100 }
    const created = textDrawingStrategy.create('text-1', point, point)
    assert.equal(created.text, '文本')
    assert.equal(created.fontSize, 14)
    const drawing = {
      ...created,
      text: '测试文字',
      fontSize: 20,
      style: { borderColor: '#ff0000' },
      startX: 30,
      startY: 40,
      endX: 30,
      endY: 40,
    }
    const calls = []
    const context = {
      save() {},
      restore() {},
      scale: (...args) => calls.push(['scale', ...args]),
      fillText: (...args) => calls.push(['text', ...args]),
    }
    textDrawingStrategy.draw(drawing, { context, horizontalPixelRatio: 2, verticalPixelRatio: 2 })
    assert.equal(context.fillStyle, '#ff0000')
    assert.match(context.font, /^20px /)
    assert.deepEqual(calls, [
      ['scale', 2, 2],
      ['text', '测试文字', 30, 40],
    ])
    assert.deepEqual(textDrawingStrategy.hitTest(drawing, 100, 40), { part: 'body' })
    assert.equal(textDrawingStrategy.hitTest(drawing, 120, 40), undefined)
    const moved = textDrawingStrategy.updateForDrag({
      originalCoordinates: drawing,
      originCoordinate: { x: 30, y: 40 },
      currentCoordinate: { x: 35, y: 50 },
      pointAtCoordinate: (x, y) => ({ time: x, price: y }),
    })
    assert.deepEqual(moved, { start: { time: 35, price: 50 }, end: { time: 35, price: 50 } })
  } finally {
    globalThis.document = previousDocument
  }
})
