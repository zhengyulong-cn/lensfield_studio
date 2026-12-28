import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  calendarWeekdays,
  isWeekend,
  moveDate,
  moveWeekday,
} from '../src/features/review-journal/journal-date.ts'

test('周末不可选，日期切换跳过周六和周日', () => {
  assert.equal(isWeekend('2026-12-25'), false)
  assert.equal(isWeekend('2026-12-26'), true)
  assert.equal(isWeekend('2026-12-27'), true)
  assert.equal(moveWeekday('2026-12-25', 1), '2026-12-28')
  assert.equal(moveWeekday('2026-12-28', -1), '2026-12-25')
  assert.equal(moveWeekday('2027-01-01', 1), '2027-01-04')
  assert.equal(moveWeekday('2027-01-04', -1), '2027-01-01')
  assert.equal(moveDate('2026-12-25', 1), '2026-12-26')
})

test('日历隐藏周末但保留正确的周与跨月排列', () => {
  const dates = calendarWeekdays('2026-02')
  assert.deepEqual(dates.slice(0, 10), [
    '2026-01-26',
    '2026-01-27',
    '2026-01-28',
    '2026-01-29',
    '2026-01-30',
    '2026-02-02',
    '2026-02-03',
    '2026-02-04',
    '2026-02-05',
    '2026-02-06',
  ])
  for (const month of ['2026-02', '2026-08', '2026-12']) {
    const calendar = calendarWeekdays(month)
    assert.equal(calendar.length, 30)
    assert.ok(
      calendar.every(
        (date, index) => !isWeekend(date) && new Date(date).getUTCDay() === (index % 5) + 1,
      ),
    )
    for (let day = 1; day <= 31; day++) {
      const date = `${month}-${String(day).padStart(2, '0')}`
      const parsed = new Date(date)
      if (
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === date &&
        !isWeekend(date)
      )
        assert.ok(calendar.includes(date), date)
    }
  }
})
