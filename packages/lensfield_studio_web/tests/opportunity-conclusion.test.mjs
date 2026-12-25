import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  assessFiveMinute,
  assessFiveMinuteResult,
  assessThirtyMinute,
  concludeOpportunity,
  emaRelationLabel,
  matchesOpportunityFilter,
  trendDirection,
  trendDirectionLabel,
  trendSegmentLabel,
} from '../src/components/chart-workspace/scanner/opportunity-conclusion.ts'
import { selectCandleHistory } from '../src/components/chart-workspace/scanner/candle-history.ts'

const signal = (direction, volume = 'high') => ({
  bullish: direction === 'bullish',
  bearish: direction === 'bearish',
  volume,
})
const analysis = (overrides = {}) => ({
  status: 'ready',
  structure: null,
  macd: '数据不足',
  ema20: 101,
  ema120: 100,
  segmentDirection: 'up',
  segmentType: 'continuing',
  recentCandles: [signal('bullish')],
  ...overrides,
})
const structure = (kind, pattern = 1) => ({ kind, pattern, index: 1, price: 100 })

test('均线关系显示大于、等于、小于或数据不足', () => {
  assert.equal(emaRelationLabel(analysis({ ema20: 101, ema120: 100 })), 'EMA20 > EMA120')
  assert.equal(emaRelationLabel(analysis({ ema20: 100, ema120: 100 })), 'EMA20 = EMA120')
  assert.equal(emaRelationLabel(analysis({ ema20: 99, ema120: 100 })), 'EMA20 < EMA120')
  assert.equal(emaRelationLabel(analysis({ ema20: undefined })), '—')
  assert.equal(emaRelationLabel(analysis({ ema20: NaN })), '—')
})

test('趋势方向优先采用线段结构，无结构时比较均线', () => {
  for (const [ema20, item, label, direction] of [
    [101, null, '多头', 'bullish'],
    [100, null, '多头', 'bullish'],
    [99, null, '空头', 'bearish'],
    [101, structure(-1), '多头', 'bullish'],
    [101, structure(1), '空头（多转空）', 'bearish'],
    [99, structure(1), '空头', 'bearish'],
    [99, structure(-1), '多头（空转多）', 'bullish'],
    [101, structure(1, 7), '多头受阻', 'bearish'],
    [99, structure(-1, 7), '空头受阻', 'bullish'],
    [100, structure(1, 7), '多头受阻', 'bearish'],
    [100, structure(-1, 7), '空头受阻', 'bullish'],
    [101, structure(-1, 7), '空头受阻', 'bullish'],
    [99, structure(1, 7), '多头受阻', 'bearish'],
  ]) {
    const input = analysis({ ema20, structure: item })
    assert.equal(trendDirectionLabel(input), label)
    assert.equal(trendDirection(input), direction)
  }
  assert.equal(trendDirection(analysis({ ema20: undefined })), null)
  assert.equal(
    trendDirectionLabel(analysis({ ema20: undefined, structure: structure(-1) })),
    '多头',
  )
  assert.equal(
    trendDirectionLabel(analysis({ ema120: undefined, structure: structure(1, 7) })),
    '多头受阻',
  )
  assert.equal(trendDirection(analysis({ status: 'conflict' })), null)
})

test('线段类型区分趋势推动、回调和潜在反转', () => {
  for (const [trend, segment, type, expected] of [
    ['bullish', 'up', 'continuing', '多头趋势推动段'],
    ['bullish', 'up', 'signal', '多头趋势推动段潜在反转'],
    ['bullish', 'down', 'continuing', '多头趋势回调段'],
    ['bullish', 'down', 'signal', '多头趋势回调段潜在反转'],
    ['bearish', 'down', 'continuing', '空头趋势推动段'],
    ['bearish', 'down', 'signal', '空头趋势推动段潜在反转'],
    ['bearish', 'up', 'continuing', '空头趋势回调段'],
    ['bearish', 'up', 'signal', '空头趋势回调段潜在反转'],
  ])
    assert.equal(trendSegmentLabel(trend, segment, type), expected)
})

test('六种趋势分别按多空归类，预备池和机会池均使用相同方向', () => {
  for (const [ema20, item, label, direction, segmentDirection] of [
    [101, structure(-1), '多头', 'bullish', 'up'],
    [101, structure(-1, 7), '空头受阻', 'bullish', 'up'],
    [99, structure(-1), '多头（空转多）', 'bullish', 'up'],
    [99, structure(1), '空头', 'bearish', 'down'],
    [99, structure(1, 7), '多头受阻', 'bearish', 'down'],
    [101, structure(1), '空头（多转空）', 'bearish', 'down'],
  ]) {
    const input = analysis({
      ema20,
      structure: item,
      segmentDirection,
      segmentType: 'continuing',
      recentCandles: [signal(direction)],
    })
    assert.equal(trendDirectionLabel(input), label)
    assert.equal(trendDirection(input), direction)
    assert.equal(assessThirtyMinute(input).direction, direction)
    assert.equal(assessFiveMinute(input), direction)
    const combined = concludeOpportunity(input, input)
    assert.equal(combined.direction, direction)
    assert.equal(combined.openingDirection, direction)
    assert.equal(
      matchesOpportunityFilter(combined.direction, combined.opening, true, true, false, null),
      true,
    )
  }
})

test('预备池仅接受推动延续或回调潜在反转，并要求对应方向放量', () => {
  for (const [direction, ema20, forward, reverse] of [
    ['bullish', 101, 'up', 'down'],
    ['bearish', 99, 'down', 'up'],
  ]) {
    for (const [segmentDirection, segmentType, expected] of [
      [forward, 'continuing', direction],
      [forward, 'signal', null],
      [reverse, 'continuing', null],
      [reverse, 'signal', direction],
    ]) {
      const input = analysis({
        ema20,
        segmentDirection,
        segmentType,
        recentCandles: [signal(direction)],
      })
      assert.equal(assessThirtyMinute(input).direction, expected)
    }
    const opposite = direction === 'bullish' ? 'bearish' : 'bullish'
    const input = analysis({
      ema20,
      segmentDirection: forward,
      recentCandles: [
        signal(direction, 'normal'),
        signal(opposite, 'high'),
        signal(direction, 'extreme'),
      ],
    })
    assert.equal(assessThirtyMinute(input).direction, direction)
    assert.equal(
      assessThirtyMinute({
        ...input,
        recentCandles: [signal(direction, 'normal'), signal(opposite)],
      }).direction,
      null,
    )
    assert.equal(
      assessThirtyMinute({
        ...input,
        recentCandles: [{ bullish: true, bearish: true, volume: 'high' }],
      }).direction,
      null,
    )
    assert.equal(
      assessThirtyMinute({ ...input, recentCandles: [signal(direction, 'unavailable')] }).label,
      '30F成交量数据不足',
    )
  }
})

test('机会池独立使用 5F 趋势和最新形态', () => {
  for (const [ema20, item, direction] of [
    [101, null, 'bullish'],
    [99, structure(-1, 7), 'bullish'],
    [99, null, 'bearish'],
    [101, structure(1, 7), 'bearish'],
  ]) {
    const five = analysis({ ema20, structure: item, recentCandles: [signal(direction, 'normal')] })
    assert.equal(assessFiveMinute(five), direction)
    assert.equal(
      assessFiveMinute({ ...five, recentCandles: [{ bullish: true, bearish: true }] }),
      direction,
    )
    assert.equal(assessFiveMinute({ ...five, status: 'error' }), null)
    const result = concludeOpportunity(analysis({ status: 'error' }), five)
    assert.equal(result.direction, null)
    assert.equal(result.openingDirection, direction)
    assert.equal(result.opening, true)
    assert.equal(
      matchesOpportunityFilter(result.direction, result.opening, false, true, false, null),
      true,
    )
    assert.equal(
      matchesOpportunityFilter(result.direction, result.opening, true, true, false, null),
      false,
    )
  }
})

test('两个池同时勾选取交集，ADX 独立过滤', () => {
  for (const [direction, opening, preparationFilter, openingFilter, expected] of [
    [null, false, false, false, true],
    ['bullish', false, true, false, true],
    [null, true, false, true, true],
    [null, true, true, true, false],
    ['bearish', false, true, true, false],
    ['bearish', true, true, true, true],
  ]) {
    assert.equal(
      matchesOpportunityFilter(direction, opening, preparationFilter, openingFilter, false, null),
      expected,
    )
    assert.equal(
      matchesOpportunityFilter(
        direction,
        opening,
        preparationFilter,
        openingFilter,
        true,
        '低位发散',
      ),
      expected,
    )
    assert.equal(
      matchesOpportunityFilter(
        direction,
        opening,
        preparationFilter,
        openingFilter,
        true,
        '高位收敛',
      ),
      false,
    )
  }
})

test('30F 和 5F 的结论分别显示，包括不同方向和独立加载状态', () => {
  const thirty = analysis({ recentCandles: [signal('bullish')] })
  const five = analysis({ ema20: 99, recentCandles: [signal('bearish')] })
  const result = concludeOpportunity(thirty, five)
  assert.deepEqual(result.preparation, { direction: 'bullish', label: '多头机会' })
  assert.deepEqual(result.openingResult, { direction: 'bearish', label: '开空机会' })
  assert.deepEqual(assessFiveMinuteResult({ ...five, status: 'loading' }), {
    direction: null,
    label: '5F加载中',
  })
  const failed = concludeOpportunity({ ...thirty, status: 'error' }, five)
  assert.equal(failed.preparation.label, '30F行情异常')
  assert.equal(failed.openingResult.label, '开空机会')
})

test('最近形态按 K 线去重，保留最新三根及对应成交量', () => {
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
  const bars = [1, 2, 3, 4].map((time) => ({ time }))
  const items = selectCandleHistory(
    bars,
    [
      flags({ bullishEngulfing: true }),
      flags({ longLowerShadow: true }),
      flags({ bearishEngulfing: true }),
      flags({ bullishEngulfing: true, longUpperShadow: true }),
    ],
    ['high', 'normal', 'extreme', 'normal'],
  )
  assert.deepEqual(
    items.map((item) => item.time),
    [4, 3, 2],
  )
  assert.equal(items[0].bullish, true)
  assert.equal(items[0].bearish, true)
  assert.equal(items[1].volume, 'extreme')
})
