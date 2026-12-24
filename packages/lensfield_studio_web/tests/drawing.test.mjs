import assert from 'node:assert/strict'
import { test } from 'node:test'
import { visibleDrawings } from '../src/components/chart-workspace/drawing/context.ts'
import { fillWithOpacity, resolveStyle } from '../src/components/chart-workspace/drawing/styles.ts'
import {
  drawDrawingLabel,
  drawDrawingLabels,
} from '../src/components/chart-workspace/drawing/label.ts'
import {
  fibonacciPrice,
  FIBONACCI_BANDS,
  FIBONACCI_LEVELS,
} from '../src/components/chart-workspace/drawing/fibonacci.ts'
import {
  targetPrice,
  TARGET_BAND_COLORS,
  TARGET_RATIOS,
} from '../src/components/chart-workspace/drawing/targetLine.ts'
import {
  coordinateAtLogical,
  logicalAtCoordinate,
  logicalAtTime,
  timeAtLogical,
} from '../src/components/chart-workspace/drawing/timeMapping.ts'

test('度量目标线按价差计算三个区域，支持上涨和下跌', () => {
  assert.deepEqual(TARGET_RATIOS, [0, 1, 2, 3])
  assert.equal(new Set(TARGET_BAND_COLORS).size, 3)
  assert.deepEqual(
    TARGET_RATIOS.map((ratio) => targetPrice(904, 907, ratio)),
    [904, 907, 910, 913],
  )
  assert.deepEqual(
    TARGET_RATIOS.map((ratio) => targetPrice(907, 904, ratio)),
    [907, 904, 901, 898],
  )
})

test('黄金分割按起点到终点计算价格，四个区域连续覆盖完整区间', () => {
  assert.deepEqual(FIBONACCI_LEVELS, [0, 0.191, 0.382, 0.5, 0.618, 1])
  assert.deepEqual(
    FIBONACCI_BANDS.map(({ from, to }) => [from, to]),
    [
      [0, 0.382],
      [0.382, 0.5],
      [0.5, 0.618],
      [0.618, 1],
    ],
  )
  assert.equal(fibonacciPrice(100, 200, 0.382), 138.2)
  assert.equal(fibonacciPrice(200, 100, 0.382), 161.8)
  assert.equal(fibonacciPrice(200, 100, 0), 200)
  assert.equal(fibonacciPrice(200, 100, 1), 100)
})

test('跨周期绘图在大周期 K 线之间保留位置', () => {
  const bars30 = [{ time: 1800 }, { time: 3600 }, { time: 5400 }]
  const scale = {
    logicalToCoordinate: (index) => (Number.isInteger(index) ? 100 + index * 30 : 0),
    coordinateToLogical: (coordinate) => Math.ceil((coordinate - 100) / 30),
  }
  const fiveMinutePoints = [2100, 2700, 3300]
  const coordinates = fiveMinutePoints.map((time) =>
    coordinateAtLogical(scale, logicalAtTime(bars30, time, 1800)),
  )
  assert.deepEqual(coordinates, [105, 115, 125])
  for (let index = 0; index < coordinates.length; index++) {
    const logical = logicalAtCoordinate(scale, coordinates[index])
    assert.equal(timeAtLogical(bars30, logical, 1800), fiveMinutePoints[index])
  }
  assert.equal(coordinateAtLogical(scale, 1), 130)
  assert.equal(coordinateAtLogical(scale, -0.5), 85)
  assert.equal(logicalAtCoordinate(scale, 85), -0.5)
})

test('绘图按合约和周期过滤，跨周期图形在其他周期可见', () => {
  const local = { id: 'local', symbol: 'jm', period: 300, crossPeriod: false }
  const shared = { id: 'shared', symbol: 'jm', period: 900, crossPeriod: true }
  const other = { id: 'other', symbol: 'fg', period: 300, crossPeriod: true }
  assert.deepEqual(visibleDrawings([local, shared, other], 'jm', 300), [local, shared])
  assert.deepEqual(visibleDrawings([local, shared, other], 'jm', 1800), [shared])
  assert.deepEqual(visibleDrawings([local, shared, other], 'fg', 300), [other])
})

test('右侧空白位置按周期推算时间，新增 K 线后保持相同时间', () => {
  const bars = [{ time: 1000 }, { time: 1300 }, { time: 1600 }]
  const projected = timeAtLogical(bars, 4.5, 300)
  assert.equal(projected, 2350)
  assert.equal(logicalAtTime(bars, projected, 300), 4.5)
  const updated = [...bars, { time: 1900 }, { time: 2200 }]
  assert.equal(logicalAtTime(updated, projected, 300), 4.5)
  assert.equal(logicalAtTime([{ time: 700 }, { time: 1600 }], projected, 900), 1 + 750 / 900)
})

test('时间映射保留历史插值与无效输入处理', () => {
  const bars = [{ time: 1000 }, { time: 1300 }, { time: 1900 }]
  assert.equal(timeAtLogical(bars, 1.5, 300), 1600)
  assert.equal(logicalAtTime(bars, 1600, 300), 1.5)
  assert.equal(timeAtLogical([{ time: 1000 }], 1, 300), 1300)
  assert.equal(logicalAtTime([{ time: 1000 }], 1300, 300), 1)
  assert.equal(timeAtLogical([], 1, 300), undefined)
  assert.equal(timeAtLogical(bars, -1, 300), undefined)
  assert.equal(logicalAtTime(bars, 999, 300), null)
  assert.equal(logicalAtTime(bars, 2000, 0), null)
})

test('图形样式保持默认颜色，单项修改不会覆盖其余样式', () => {
  const line = { tool: 'segment', start: { price: 100 }, end: { price: 110 } }
  assert.equal(resolveStyle(line).borderColor, '#2563eb')
  assert.deepEqual(resolveStyle({ ...line, style: { borderColor: '#123456', borderWidth: 4 } }), {
    borderColor: '#123456',
    fillColor: '#2563eb',
    secondaryFillColor: '#16a34a',
    borderWidth: 4,
  })
  const measure = { ...line, tool: 'measure', end: { price: 90 } }
  assert.equal(resolveStyle(measure).fillColor, '#16a34a')
  const position = { ...line, tool: 'long_position', style: { secondaryFillColor: '#123456' } }
  assert.equal(resolveStyle(position).fillColor, '#dc2626')
  assert.equal(resolveStyle(position).secondaryFillColor, '#123456')
  assert.equal(fillWithOpacity('#123456', 0.1), '#1234561a')
})

test('绘图标签适配不同像素比并保持在画布内', () => {
  const rectangles = []
  const texts = []
  const scales = []
  const context = {
    canvas: { width: 600, height: 400 },
    save() {},
    restore() {},
    scale: (...value) => scales.push(value),
    measureText: (text) => ({ width: text.length * 10 }),
    beginPath() {},
    roundRect: (...value) => rectangles.push(value),
    fill() {},
    stroke() {},
    fillText: (...value) => texts.push(value),
  }
  drawDrawingLabel(
    { context, horizontalPixelRatio: 2, verticalPixelRatio: 1.5 },
    { lines: ['止盈 100.00'], x: 295, y: 30, accent: '#dc2626', anchor: 'bottom' },
  )
  assert.deepEqual(scales[0], [2, 1.5])
  assert.match(context.font, /12px/)
  const [left, top, width] = rectangles[0]
  assert.ok(left >= 0 && left + width <= 300)
  assert.ok(top >= 0)
  assert.equal(texts[0][0], '止盈 100.00')
})

test('绘图标签冲突时优先显示选中图形，并跳过画面外标签', () => {
  const texts = []
  const context = {
    canvas: { width: 140, height: 80 },
    save() {},
    restore() {},
    scale() {},
    measureText: (text) => ({ width: text.length * 30 }),
    beginPath() {},
    roundRect() {},
    fill() {},
    fillText: (text) => texts.push(text),
  }
  drawDrawingLabels({ context, horizontalPixelRatio: 1, verticalPixelRatio: 1 }, [
    { lines: ['旧标签'], x: 70, y: 40, accent: '#111111' },
    { lines: ['选中'], x: 70, y: 40, accent: '#111111', priority: true },
    { lines: ['画外'], x: 200, y: 40, accent: '#111111' },
  ])
  assert.deepEqual(texts, ['选中'])
})
