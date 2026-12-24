import assert from 'node:assert/strict'
import { test } from 'node:test'
import { visibleDrawings } from '../src/components/chart-workspace/drawing/context.ts'
import { fillWithOpacity, resolveStyle } from '../src/components/chart-workspace/drawing/styles.ts'
import {
  logicalAtTime,
  timeAtLogical,
} from '../src/components/chart-workspace/drawing/timeMapping.ts'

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
