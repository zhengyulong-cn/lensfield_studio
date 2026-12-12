import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  initialLayoutState,
  layoutCounts,
  reduceLayout,
  visiblePeriods,
} from '../src/components/chart-workspace/layout/layout.ts'

test('layout sizes use row by column and invalid hidden selection is ignored', () => {
  assert.deepEqual(layoutCounts, { single: 1, '1x2': 2, '2x1': 2, '2x2': 4 })
  assert.equal(reduceLayout(initialLayoutState, { type: 'select', id: 1 }), initialLayoutState)
  let state = reduceLayout(initialLayoutState, { type: 'layout', layout: '2x2' })
  state = reduceLayout(state, { type: 'select', id: 3 })
  assert.equal(state.activeId, 3)
  state = reduceLayout(state, { type: 'layout', layout: '1x2' })
  assert.equal(state.activeId, 0)
  assert.equal(state.panels.length, 4)
})

test('visible periods are deduplicated and hidden panels do not request streams', () => {
  let state = reduceLayout(initialLayoutState, { type: 'layout', layout: '2x2' })
  state = reduceLayout(state, { type: 'select', id: 3 })
  state = reduceLayout(state, { type: 'period', period: 900 })
  assert.deepEqual([...visiblePeriods(state)], [300, 900])
  state = reduceLayout(state, { type: 'layout', layout: '1x2' })
  assert.deepEqual([...visiblePeriods(state)], [300])
  state = reduceLayout(state, { type: 'layout', layout: '2x2' })
  assert.deepEqual([...visiblePeriods(state)], [300, 900])
})

test('period and indicators only change the selected chart and persist when hidden', () => {
  let state = reduceLayout(initialLayoutState, { type: 'layout', layout: '2x2' })
  state = reduceLayout(state, { type: 'select', id: 2 })
  state = reduceLayout(state, { type: 'period', period: 900 })
  state = reduceLayout(state, { type: 'indicator', id: 'ema', enabled: true })
  state = reduceLayout(state, { type: 'indicator', id: 'macd', enabled: true })
  assert.deepEqual(state.panels[2], { id: 2, period: 900, indicators: ['ema', 'macd'] })
  assert.deepEqual(state.panels[0], { id: 0, period: 300, indicators: [] })
  state = reduceLayout(state, { type: 'layout', layout: 'single' })
  state = reduceLayout(state, { type: 'period', period: 1800 })
  state = reduceLayout(state, { type: 'layout', layout: '2x2' })
  assert.deepEqual(state.panels[2], { id: 2, period: 900, indicators: ['ema', 'macd'] })
  assert.equal(state.panels[0].period, 1800)
  state = reduceLayout(state, { type: 'select', id: 2 })
  state = reduceLayout(state, { type: 'indicator', id: 'ema', enabled: false })
  assert.deepEqual(state.panels[2].indicators, ['macd'])
})
