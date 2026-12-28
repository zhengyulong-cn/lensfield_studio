import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  filterReviewContract,
  reviewSymbols,
  sortForReview,
} from '../src/features/trade-records/review.ts'
import { reviewRange, reviewWarning } from '../src/components/chart-workspace/review/review.ts'

const trade = (open, close) => ({
  open: open === null ? null : { index: open, price: 123 },
  close: close === null ? null : { index: close, price: 140 },
  closed: close !== null,
})

test('复盘按平仓时间倒序，同一时间按开仓时间排序，未平仓排最后且不改动原列表', () => {
  const rows = [
    { id: 1, open_time: '2026-12-10', close_time: null },
    { id: 2, open_time: '2026-11-01', close_time: '2026-12-02' },
    { id: 3, open_time: '2026-11-03', close_time: '2026-12-02' },
    { id: 4, open_time: '2026-10-03', close_time: '2026-12-03' },
  ]
  assert.deepEqual(
    sortForReview(rows).map((r) => r.id),
    [4, 3, 2, 1],
  )
  assert.deepEqual(
    rows.map((r) => r.id),
    [1, 2, 3, 4],
  )
})

test('匹配大小写、交易所前缀及已过期的历史合约，不猜测重名合约', () => {
  const resolve = reviewSymbols(
    [{ symbol: '["DCE","jm2705"]' }],
    [
      { exchange: 'DCE', contract: 'jm2705' },
      { exchange: 'CZCE', contract: 'FG701' },
      { exchange: 'A', contract: 'x' },
      { exchange: 'B', contract: 'X' },
    ],
  )
  assert.equal(resolve(' JM2705 '), '["DCE","jm2705"]')
  assert.equal(resolve('dce.JM2705'), '["DCE","jm2705"]')
  assert.equal(resolve('fg701'), '["CZCE","FG701"]')
  assert.equal(resolve('A.x'), '["A","x"]')
  assert.equal(resolve('X'), null)
  assert.equal(resolve('unknown'), undefined)
})

test('复盘仅筛选选中合约，同时兼容交易所前缀和大小写', () => {
  const resolve = reviewSymbols(
    [],
    [
      { exchange: 'DCE', contract: 'jm2705' },
      { exchange: 'CZCE', contract: 'FG701' },
    ],
  )
  const rows = [
    { id: 1, contract: 'jm2705' },
    { id: 2, contract: 'dce.JM2705' },
    { id: 3, contract: 'FG701' },
  ]
  assert.equal(filterReviewContract(rows, rows[0], false, resolve), rows)
  assert.equal(filterReviewContract(rows, undefined, true, resolve), rows)
  assert.deepEqual(
    filterReviewContract(rows, rows[0], true, resolve).map((row) => row.id),
    [1, 2],
  )
  assert.deepEqual(
    filterReviewContract(rows, rows[2], true, resolve).map((row) => row.id),
    [3],
  )
})

test('复盘短交易居中显示 150 根，前后不足时平移窗口，精确覆盖 150 根的持仓', () => {
  assert.deepEqual(reviewRange(500, trade(180, 209)), { from: 120, to: 269 })
  assert.deepEqual(reviewRange(500, trade(0, 10)), { from: 0, to: 149 })
  assert.deepEqual(reviewRange(500, trade(490, 499)), { from: 350, to: 499 })
  assert.deepEqual(reviewRange(500, trade(200, 349)), { from: 200, to: 349 })
  assert.deepEqual(reviewRange(100, trade(5, 30)), { from: 0, to: 99 })
})

test('复盘长交易优先显示两端，同根和未平仓保留 150 根，无对应行情不伪造点位', () => {
  const range = reviewRange(4000, trade(200, 3500))
  assert.ok(range.from < 200 && range.to > 3500)
  for (const position of [trade(175, 175), trade(175, null), trade(null, 175)]) {
    const { from, to } = reviewRange(500, position)
    assert.equal(to - from + 1, 150)
    assert.ok(from <= 175 && to >= 175)
  }
  assert.equal(reviewWarning(trade(400, null)), null)
  assert.match(reviewWarning({ ...trade(400, null), closed: true }), /平仓/)
  assert.equal(reviewRange(500, trade(null, null)), null)
})
