import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  assessThirtyMinute,
  matchesFiveMinuteStructure,
  concludeOpportunity,
  matchesOpportunityFilter,
  operationDirection,
} from '../src/components/chart-workspace/scanner/opportunity-conclusion.ts'
import { selectCandleHistory } from '../src/components/chart-workspace/scanner/candle-history.ts'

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
  recentCandles: selectCandleHistory([{ time: 1 }], [signal], ['high']),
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
    [-1, ['绿柱减弱', '红柱增强'], ['bullishEngulfing', 'longLowerShadow'], 'bullish'],
    [1, ['红柱减弱', '绿柱增强'], ['bearishEngulfing', 'longUpperShadow'], 'bearish'],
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

test('30F requires matching direction, MACD and candle conditions', () => {
  assert.equal(
    assessThirtyMinute(analysis(-1, 1, '绿柱增强', flags({ bullishEngulfing: true }))).direction,
    null,
  )
  assert.equal(
    assessThirtyMinute(analysis(-1, 1, '绿柱减弱', flags({ bearishEngulfing: true }))).direction,
    null,
  )
  assert.equal(assessThirtyMinute(analysis(1, 1, '绿柱增强', flags())).direction, null)
  assert.equal(
    assessThirtyMinute({
      ...analysis(-1, 1, '绿柱减弱', flags({ bullishEngulfing: true })),
      structure: null,
    }).direction,
    'bullish',
  )
})

test('bullish opportunities require a high-volume bullish marker among recent signals', () => {
  const state = analysis(-1, 1, '红柱增强', flags())
  const signal = (bullish, volume) => ({ bullish, volume })
  for (const volume of ['high', 'extreme']) {
    const history = [signal(false, 'normal'), signal(true, volume), signal(false, 'high')]
    assert.equal(assessThirtyMinute({ ...state, recentCandles: history }).label, '多头机会')
    assert.equal(
      concludeOpportunity({ ...state, recentCandles: history }, analysis(-1, 1, '红柱增强')).label,
      '开多机会',
    )
  }
  assert.equal(
    assessThirtyMinute({ ...state, recentCandles: [signal(true, 'normal'), signal(false, 'high')] })
      .label,
    '暂无机会',
  )
  assert.equal(
    assessThirtyMinute({ ...state, recentCandles: [signal(true, 'unavailable')] }).label,
    '30F成交量数据不足',
  )
  assert.equal(assessThirtyMinute({ ...state, recentCandles: [] }).label, '暂无机会')
})

test('conflicting directions, errors and unavailable volume cannot confirm an opportunity', () => {
  const thirty = analysis(1, 1, '红柱减弱', flags({ longUpperShadow: true }))
  assert.equal(assessThirtyMinute({ ...thirty, status: 'conflict' }).label, '30F信号冲突')
  assert.equal(
    assessThirtyMinute({ ...thirty, recentCandles: [{ bearish: true, volume: 'unavailable' }] })
      .label,
    '30F成交量数据不足',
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
  const bullish = analysis(-1, 7, '绿柱减弱', flags({ bullishEngulfing: true }))
  const bearish = analysis(1, 5, '红柱减弱', flags({ longUpperShadow: true }))
  assert.equal(concludeOpportunity(bullish, analysis(-1, 5, '数据不足')).label, '开多机会')
  assert.equal(concludeOpportunity(bearish, analysis(1, 7, '数据不足')).label, '开空机会')
  assert.equal(concludeOpportunity(bullish, analysis(1, 1, '红柱增强')).label, '多头机会')
  assert.equal(
    concludeOpportunity({ ...bullish, macd: '绿柱增强' }, analysis(-1, 1, '红柱增强')).label,
    '暂无机会',
  )
  assert.equal(
    concludeOpportunity({ ...bullish, recentCandles: [] }, analysis(-1, 1, '红柱增强')).label,
    '暂无机会',
  )
  assert.deepEqual(
    concludeOpportunity(bullish, { ...analysis(-1, 1, '红柱增强'), status: 'error' }),
    { direction: 'bullish', opening: false, label: '多头机会', detail: '5F行情异常' },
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
    [-1, '绿柱减弱', 'bullishEngulfing', 'bullish'],
    [1, '红柱减弱', 'bearishEngulfing', 'bearish'],
  ]) {
    const thirty = analysis(kind, 1, macd, flags({ [candle]: true }))
    const five = analysis(kind, 1, macd)
    for (const adx of [
      '低位发散',
      '高位发散',
      '超低位沉寂',
      '低位收敛',
      '高位收敛',
      null,
      undefined,
    ]) {
      const conclusion = concludeOpportunity({ ...thirty, adx }, five)
      assert.equal(conclusion.direction, direction)
      assert.equal(conclusion.label, kind === -1 ? '开多机会' : '开空机会')
      const allowed = ['低位发散', '高位发散', '超低位沉寂'].includes(adx)
      for (const [opportunitiesOnly, openingsOnly] of [
        [false, false],
        [true, false],
        [false, true],
        [true, true],
      ]) {
        assert.equal(
          matchesOpportunityFilter(direction, true, opportunitiesOnly, openingsOnly, false, adx),
          true,
        )
        assert.equal(
          matchesOpportunityFilter(direction, true, opportunitiesOnly, openingsOnly, true, adx),
          allowed,
        )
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
    assert.equal(matchesOpportunityFilter(direction, false, true, true, false, null), false)
    assert.equal(matchesOpportunityFilter(direction, false, true, true, true, '低位发散'), false)
    assert.equal(matchesOpportunityFilter(direction, true, true, true, false, null), true)
  }
  assert.equal(matchesOpportunityFilter(null, false, false, false, false, null), true)
  assert.equal(matchesOpportunityFilter(null, false, true, false, false, null), false)
  assert.equal(matchesOpportunityFilter(null, false, false, true, false, null), false)
})

test('both opportunity filters use the recent high-volume bullish condition', () => {
  const thirty = {
    ...analysis(-1, 1, '绿柱减弱'),
    recentCandles: [{ bullish: true, volume: 'high' }],
  }
  const longStructure = analysis(-1, 1, '红柱增强')
  const shortStructure = analysis(1, 1, '红柱增强')
  for (const [history, five, directionalVisible, openingVisible] of [
    [thirty.recentCandles, longStructure, true, true],
    [thirty.recentCandles, shortStructure, true, false],
    [[{ bullish: true, volume: 'normal' }], longStructure, false, false],
    [[{ bullish: false, volume: 'high' }], longStructure, false, false],
  ]) {
    const conclusion = concludeOpportunity({ ...thirty, recentCandles: history }, five)
    assert.equal(
      matchesOpportunityFilter(conclusion.direction, conclusion.opening, true, false, false, null),
      directionalVisible,
    )
    assert.equal(
      matchesOpportunityFilter(conclusion.direction, conclusion.opening, false, true, false, null),
      openingVisible,
    )
  }
})

test('both filters require a high-volume bearish marker and only openings need 5F confirmation', () => {
  const thirty = analysis(1, 1, '绿柱增强')
  const bars = [{ time: 1 }, { time: 2 }, { time: 3 }, { time: 4 }]
  for (const marker of ['bearishEngulfing', 'longUpperShadow']) {
    for (const [volume, fifthKind, expired, label] of [
      ['high', 1, false, '开空机会'],
      ['extreme', 1, false, '开空机会'],
      ['high', -1, false, '空头机会'],
      ['normal', 1, false, '暂无机会'],
      ['high', 1, true, '暂无机会'],
    ]) {
      const signals = [
        flags({ [marker]: true }),
        flags({ bullishEngulfing: true }),
        flags({ longLowerShadow: true }),
        flags({ rawBearishEngulfing: true, bearishEngulfing: expired }),
      ]
      const recentCandles = selectCandleHistory(bars, signals, [volume, 'high', 'normal', 'normal'])
      const result = concludeOpportunity(
        { ...thirty, recentCandles },
        analysis(fifthKind, 5, '数据不足'),
      )
      assert.equal(result.label, label)
      assert.equal(
        matchesOpportunityFilter(result.direction, result.opening, true, false, false, null),
        label !== '暂无机会',
      )
      assert.equal(
        matchesOpportunityFilter(result.direction, result.opening, false, true, false, null),
        label === '开空机会',
      )
    }
  }
})

test('both filters use only the last three displayed markers and their own volumes', () => {
  const bars = Array.from({ length: 5 }, (_, index) => ({ time: index + 1 }))
  for (const marker of ['bullishEngulfing', 'longLowerShadow']) {
    const signals = [
      flags({ [marker]: true }),
      flags({ rawBullishEngulfing: true }),
      flags({ longUpperShadow: true }),
      flags({ bearishEngulfing: true }),
      flags(),
    ]
    const volumes = ['high', 'normal', 'normal', 'high', 'normal']
    const thirty = analysis(-1, 1, '绿柱减弱')
    const five = analysis(-1, 5, '数据不足')
    for (const expected of [true, false]) {
      const recentCandles = selectCandleHistory(bars, signals, volumes)
      const result = concludeOpportunity({ ...thirty, recentCandles }, five)
      assert.equal(result.label, expected ? '开多机会' : '暂无机会')
      assert.equal(
        matchesOpportunityFilter(result.direction, result.opening, true, false, false, null),
        expected,
      )
      assert.equal(
        matchesOpportunityFilter(result.direction, result.opening, false, true, false, null),
        expected,
      )
      signals[4] = flags({ longUpperShadow: true })
    }
  }
})
