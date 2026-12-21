import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mapOtherReviews } from '../src/features/chart-data/review-mapping.ts'

const seconds = (time) => Date.parse(time + '+08:00') / 1000
const base = ['09:05:00', '09:10:00', '09:15:00', '09:35:00'].map((time) =>
  seconds('2026-01-02T' + time),
)
const history = [{ time: base[2] }, { time: base[3] }]
const trade = {
  id: 1,
  direction: 'long',
  open_time: '2026-01-02T09:00:00',
  open_price: 100,
  close_time: '2026-01-02T09:10:00',
  close_price: 102,
}

test('将当前行情内其他记录映射到相同周期并排除选中记录', () => {
  const records = mapOtherReviews(
    [
      trade,
      { ...trade, id: 2, open_time: '2026-01-02T09:05:00', close_time: '2026-01-02T09:10:01' },
      { ...trade, id: 3, open_time: '2026-01-02T09:20:00', close_time: null, close_price: null },
      { ...trade, id: 4, open_time: '2026-01-02T09:34:00', close_time: null, close_price: null },
    ],
    1,
    history,
    base,
  )
  assert.deepEqual(
    records.map((row) => row.id),
    [2, 4],
  )
  assert.deepEqual(records[0].open, { index: 0, price: 100 })
  assert.deepEqual(records[0].close, { index: 0, price: 102 })
  assert.deepEqual(records[1].open, { index: 1, price: 100 })
  assert.equal(records[1].close, null)
})
