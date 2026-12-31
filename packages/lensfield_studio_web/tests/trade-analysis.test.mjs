import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calcTradeDay,
  shiftMonth,
  tradingWeeks,
} from '../src/features/trade-records/analysis/trade-day.ts'
import {
  analyzeTrades,
  dailyReturn,
  returnOnInitialCapital,
  summarizeDays,
} from '../src/features/trade-records/analysis/statistics.ts'

test('日收益率以初始资金为分母，空交易日为零，盈亏缺失或初始资金无效时不计算', () => {
  const day = { net: 2000000, missing: 0, trades: [{}, {}] }
  assert.equal(dailyReturn(day, 1000000), 2)
  assert.equal(dailyReturn({ ...day, net: -1020000 }, 1000000), -1.02)
  assert.equal(dailyReturn(undefined, 1000000), 0)
  assert.equal(dailyReturn(day, null), null)
  assert.equal(dailyReturn(day, 0), null)
  assert.equal(dailyReturn({ ...day, missing: 1 }, 1000000), null)
  assert.equal(returnOnInitialCapital(350000, 0, 1000000), 0.35)
  assert.equal(returnOnInitialCapital(350000, 1, 1000000), null)
})

test('平仓按北京时间划分，周五夜盘和周末归下周一，支持跨月和跨年', () => {
  for (const [time, day] of [
    ['2026-12-21T20:59:59', '2026-12-21'],
    ['2026-12-21T21:00:00', '2026-12-22'],
    ['2026-12-21T13:00:00Z', '2026-12-22'],
    ['2026-12-21T04:59:59-08:00', '2026-12-21'],
    ['2026-12-31T21:00:00', '2027-01-01'],
    ['2026-10-30T21:00:00', '2026-11-02'],
    ['2026-10-31T02:30:00', '2026-11-02'],
    ['2026-11-01T22:00:00', '2026-11-02'],
    ['2026-11-02T15:00:00', '2026-11-02'],
  ])
    assert.equal(calcTradeDay(time), day)
})

test('日历按周一至周五对齐并保留月初月末的空位', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  const weeks = tradingWeeks('2024-02')
  assert.deepEqual(weeks[0], [null, null, null, '2024-02-01', '2024-02-02'])
  assert.deepEqual(weeks.at(-1), ['2024-02-26', '2024-02-27', '2024-02-28', '2024-02-29', null])
  assert.equal(tradingWeeks('2026-11')[0][0], '2026-11-02')
})

function record(id, close_time, profit, fee = 1) {
  return { id, close_time, profit, fee }
}

test('按平仓顺序扣费，保本不参与胜率，交易日和逐笔收益总额一致', () => {
  const records = [
    record(4, '2026-12-22T15:00:00', 11),
    record(3, '2026-12-22T09:00:00', 0.3, 0.3),
    record(2, '2026-12-21T21:00:00', -9),
    record(1, '2026-12-21T14:00:00', 31),
    record(5, null, 0, 2),
    record(6, '2026-12-22T15:00:00', null, 3),
  ]
  const stats = analyzeTrades(records)
  assert.equal(stats.fees, 830)
  assert.equal(stats.net, 3000)
  assert.equal(stats.drawdown, 1000)
  assert.deepEqual(
    [stats.wins, stats.losses, stats.flat, stats.missing, stats.openCount],
    [2, 1, 1, 1, 1],
  )
  assert.equal(stats.winRate, 2 / 3)
  assert.equal(stats.payoff, 2)
  assert.equal(stats.profitFactor, 4)
  assert.deepEqual(
    stats.points.map((p) => p.net),
    [3000, -1000, 0, 1000],
  )
  assert.deepEqual(
    stats.points.map((p) => p.cumulative),
    [3000, 2000, 2000, 3000],
  )
  assert.equal(stats.days.get('2026-12-22').trades.length, 4)
  assert.equal(stats.days.get('2026-12-22').net, 0)
  assert.deepEqual(summarizeDays([...stats.days.values()]), {
    count: 5,
    missing: 1,
    net: stats.net,
  })
})

test('无样本、全保本、全胜、全负和同秒平仓', () => {
  const time = '2026-12-21T15:00:00'
  for (const trades of [[], [record(1, time, 1)]]) {
    const stats = analyzeTrades(trades)
    assert.equal(stats.winRate, null)
    assert.equal(stats.profitFactor, null)
    assert.equal(stats.payoff, null)
  }
  const wins = analyzeTrades([record(2, time, 3), record(1, time, 2)])
  assert.deepEqual(
    wins.points.map((p) => p.cumulative),
    [100, 300],
  )
  assert.equal(wins.profitFactor, Infinity)
  assert.equal(wins.winRate, 1)
  const loss = analyzeTrades([record(1, time, 0.2, 0.3)])
  assert.equal(loss.profitFactor, 0)
  assert.equal(loss.winRate, 0)
  assert.equal(loss.drawdown, 10)
})
