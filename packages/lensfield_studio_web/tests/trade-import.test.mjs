import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseTradeImport } from '../src/features/trade-records/batch-import.ts'

const open = {
  contract: 'DCE.jm2705',
  direction: 'short',
  lots: 2,
  open_time: '2026-12-11 21:15:00',
  open_price: 1205,
  fee: null,
}
const parse = (...records) => parseTradeImport(JSON.stringify(records))

test('识别未平仓与已平仓记录，并标注未知手续费', () => {
  const { rows } = parse(open, {
    ...open,
    close_time: '2026-12-12 09:01:00',
    close_price: 1200,
    fee: 1.25,
    profit: 100,
  })
  assert.equal(rows[0].trade.open_time, '2026-12-11T21:15:00')
  assert.equal(rows[0].trade.close_time, null)
  assert.equal(rows[0].trade.fee, 0)
  assert.equal(rows[0].missingFee, true)
  assert.equal(rows[1].trade.profit, 100)
  assert.equal(rows[1].missingFee, false)
})

test('批量导入保留标签并拒绝重复或无效标签', () => {
  const { rows } = parse({ ...open, tags: ['扛单', '情绪化开仓'] })
  assert.deepEqual(rows[0].trade.tags, ['扛单', '情绪化开仓'])
  assert.ok(parse({ ...open, tags: ['扛单', '扛单'] }).rows[0].error)
  assert.ok(parse({ ...open, tags: [''] }).rows[0].error)
})

test('拒绝不完整、不合法及无法保存的记录', () => {
  for (const patch of [
    { open_time: '2026-02-30 09:00:00' },
    { open_time: '' },
    { open_price: null },
    { lots: 1.5 },
    { direction: '多' },
    { fee: '2' },
    { close_price: 100 },
    { close_time: '2026-12-10 09:00:00', close_price: 100 },
    { profit: 1.234 },
    { screenshots: [{ id: 'file' }] },
    { unexpected: '会丢失的数据' },
  ])
    assert.ok(parse({ ...open, ...patch }).rows[0].error, JSON.stringify(patch))
  assert.ok(parseTradeImport('{}').error)
  assert.ok(parseTradeImport('[').error)
  assert.ok(parseTradeImport('[]').error)
  assert.equal(parseTradeImport('```json\n' + JSON.stringify([open]) + '\n```').rows.length, 1)
})
