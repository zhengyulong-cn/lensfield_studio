import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  assessThirtyMinute,
  matchesFiveMinuteStructure,
  concludeOpportunity,
  matchesOpportunityFilter,
  operationDirection,
} from '../src/components/chart-workspace/scanner/opportunity-conclusion.ts'

const flags = (values = {}) => ({
  rawBullishEngulfing: false,
  rawBearishEngulfing: false,
  bullishEngulfing: false,
  bearishEngulfing: false,
  longUpperShadow: false,
  longLowerShadow: false,
  shadowReady: true,
  ...values,
})
const analysis = (kind, pattern, macd, signal = flags()) => ({
  status: 'ready',
  structure: { kind, pattern, index: 50, price: 100 },
  macd,
  adx: '低位发散',
  latestCandle: signal,
  ema20: kind === -1 ? 101 : 99,
  ema120: 100,
})

test('30F resistance overrides EMA and non-resistance uses the EMA comparison', () => {
  for (const pattern of [5, 7, 8]) {
    assert.equal(operationDirection({ ...analysis(1, pattern, '红柱减弱'), ema20: 102 }), 'bearish')
    assert.equal(operationDirection({ ...analysis(-1, pattern, '绿柱减弱'), ema20: 98 }), 'bullish')
  }
  for (const structure of [null, { kind: 1, pattern: 1 }, { kind: -1, pattern: 3 }]) {
    const state = { ...analysis(1, 1, '红柱减弱'), structure }
    assert.equal(operationDirection({ ...state, ema20: 101 }), 'bullish')
    assert.equal(operationDirection({ ...state, ema20: 100 }), 'bullish')
    assert.equal(operationDirection({ ...state, ema20: 99 }), 'bearish')
    assert.equal(operationDirection({ ...state, ema20: undefined }), null)
  }
  assert.equal(operationDirection({ ...analysis(1, 7, '红柱减弱'), status: 'conflict' }), null)
  assert.equal(
    operationDirection({ ...analysis(1, 1, '红柱减弱'), status: 'insufficient', structure: null }),
    'bearish',
  )
})

test('30F bullish and bearish setups accept both matching MACD states and both candle forms', () => {
  for (const [kind, macds, forms, expected] of [
    [-1, ['绿柱减弱', '红柱增强'], ['rawBullishEngulfing', 'longLowerShadow'], 'bullish'],
    [1, ['红柱减弱', '绿柱增强'], ['rawBearishEngulfing', 'longUpperShadow'], 'bearish'],
  ]) {
    for (const pattern of [1, 5, 7])
      for (const macd of macds)
        for (const form of forms) {
          assert.equal(
            assessThirtyMinute(analysis(kind, pattern, macd, flags({ [form]: true }))).direction,
            expected,
          )
        }
  }
})

test('30F requires matching structure, MACD and the current candle', () => {
  assert.equal(
    assessThirtyMinute(analysis(-1, 1, '绿柱增强', flags({ rawBullishEngulfing: true }))).direction,
    null,
  )
  assert.equal(
    assessThirtyMinute(analysis(-1, 1, '绿柱减弱', flags({ rawBearishEngulfing: true }))).direction,
    null,
  )
  assert.equal(assessThirtyMinute(analysis(1, 1, '绿柱增强', flags())).direction, null)
  assert.equal(
    assessThirtyMinute({
      ...analysis(-1, 1, '绿柱减弱', flags({ rawBullishEngulfing: true })),
      structure: null,
    }).direction,
    'bullish',
  )
})

test('a raw engulfing signal remains eligible even when its repeated chart marker is filtered', () => {
  const repeated = flags({ rawBullishEngulfing: true, bullishEngulfing: false })
  assert.equal(assessThirtyMinute(analysis(-1, 1, '红柱增强', repeated)).label, '多头机会')
})

test('conflicting signals, errors and missing shadow history never produce an opportunity', () => {
  assert.equal(
    assessThirtyMinute(
      analysis(-1, 1, '绿柱减弱', flags({ rawBullishEngulfing: true, longUpperShadow: true })),
    ).label,
    '30F信号冲突',
  )
  assert.equal(
    assessThirtyMinute(analysis(-1, 1, '绿柱减弱', flags({ shadowReady: false }))).label,
    '30F影线数据不足',
  )
  assert.equal(
    assessThirtyMinute({ ...analysis(-1, 1, '绿柱减弱'), status: 'error' }).label,
    '30F行情异常',
  )
})

test('5F structure matches direction including resistance, and rejects errors', () => {
  for (const pattern of [1, 5, 7, 8]) {
    assert.equal(matchesFiveMinuteStructure(analysis(-1, pattern, '红柱增强'), 'bullish'), true)
    assert.equal(matchesFiveMinuteStructure(analysis(1, pattern, '绿柱增强'), 'bearish'), true)
    assert.equal(matchesFiveMinuteStructure(analysis(1, pattern, '红柱增强'), 'bullish'), false)
  }
  assert.equal(
    matchesFiveMinuteStructure(
      { ...analysis(-1, 1, '绿柱减弱'), status: 'insufficient' },
      'bullish',
    ),
    false,
  )
})

test('opening opportunity requires both the full 30F setup and matching 5F structure', () => {
  const bullish = analysis(-1, 7, '绿柱减弱', flags({ rawBullishEngulfing: true }))
  const bearish = analysis(1, 5, '红柱减弱', flags({ longUpperShadow: true }))
  assert.equal(concludeOpportunity(bullish, analysis(-1, 5, '数据不足')).label, '开多机会')
  assert.equal(concludeOpportunity(bearish, analysis(1, 7, '数据不足')).label, '开空机会')
  assert.equal(concludeOpportunity(bullish, analysis(1, 1, '红柱增强')).label, '多头机会')
  assert.equal(
    concludeOpportunity({ ...bullish, macd: '绿柱增强' }, analysis(-1, 1, '红柱增强')).label,
    '暂无机会',
  )
  assert.equal(
    concludeOpportunity({ ...bullish, latestCandle: flags() }, analysis(-1, 1, '红柱增强')).label,
    '暂无机会',
  )
  assert.deepEqual(
    concludeOpportunity(bullish, { ...analysis(-1, 1, '红柱增强'), status: 'error' }),
    { direction: 'bullish', label: '多头机会', detail: '5F行情异常' },
  )
})

test('opening conclusion follows 30F operation direction, independently of non-resistance structure', () => {
  const bull = {
    ...analysis(1, 1, '绿柱减弱', flags({ longLowerShadow: true })),
    ema20: 100,
    ema120: 100,
  }
  const bear = {
    ...analysis(-1, 1, '红柱减弱', flags({ longUpperShadow: true })),
    ema20: 99,
    ema120: 100,
  }
  assert.equal(concludeOpportunity(bull, analysis(-1, 8, '数据不足')).label, '开多机会')
  assert.equal(concludeOpportunity(bear, analysis(1, 8, '数据不足')).label, '开空机会')
  assert.equal(
    concludeOpportunity(
      { ...bull, structure: null, status: 'insufficient' },
      analysis(-1, 1, '数据不足'),
    ).label,
    '开多机会',
  )
  assert.equal(
    concludeOpportunity(
      { ...bull, structure: { kind: 1, pattern: 8 } },
      analysis(-1, 1, '数据不足'),
    ).label,
    '暂无机会',
  )
  assert.equal(
    concludeOpportunity(bull, { ...analysis(-1, 8, '数据不足'), status: 'insufficient' }).label,
    '多头机会',
  )
})

test('ADX filters displayed rows independently of opportunity conclusions', () => {
  for (const [kind, macd, candle, direction] of [
    [-1, '绿柱减弱', 'rawBullishEngulfing', 'bullish'],
    [1, '红柱减弱', 'rawBearishEngulfing', 'bearish'],
  ]) {
    const thirty = analysis(kind, 1, macd, flags({ [candle]: true }))
    const five = analysis(kind, 1, macd)
    for (const adx of ['低位发散', '高位发散', '超低位沉寂', '低位收敛', '高位收敛', null, undefined]) {
      const conclusion = concludeOpportunity({ ...thirty, adx }, five)
      assert.equal(conclusion.direction, direction)
      assert.equal(conclusion.label, kind === -1 ? '开多机会' : '开空机会')
      const allowed = ['低位发散', '高位发散', '超低位沉寂'].includes(adx)
      for (const [opportunitiesOnly, openingsOnly] of [[false, false], [true, false], [false, true], [true, true]]) {
        assert.equal(matchesOpportunityFilter(direction, true, opportunitiesOnly, openingsOnly, false, adx), true)
        assert.equal(matchesOpportunityFilter(direction, true, opportunitiesOnly, openingsOnly, true, adx), allowed)
      }
    }
  }
  assert.equal(matchesOpportunityFilter(null, false, false, false, true, '低位发散'), true)
  assert.equal(matchesOpportunityFilter(null, false, true, false, true, '低位发散'), false)
})

test('filter checkboxes include entry signals within directional opportunities', () => {
  for (const direction of ['bullish', 'bearish']) {
    assert.equal(matchesOpportunityFilter(direction, false, false, false, false, null), true)
    assert.equal(matchesOpportunityFilter(direction, false, true, false, false, null), true)
    assert.equal(matchesOpportunityFilter(direction, true, true, false, false, null), true)
    assert.equal(matchesOpportunityFilter(direction, false, false, true, false, null), false)
    assert.equal(matchesOpportunityFilter(direction, true, false, true, false, null), true)
    assert.equal(matchesOpportunityFilter(direction, false, true, true, false, null), true)
    assert.equal(matchesOpportunityFilter(direction, true, true, true, false, null), true)
  }
  assert.equal(matchesOpportunityFilter(null, false, false, false, false, null), true)
  assert.equal(matchesOpportunityFilter(null, false, true, false, false, null), false)
  assert.equal(matchesOpportunityFilter(null, false, false, true, false, null), false)
})
