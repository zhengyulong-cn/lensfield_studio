import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  tradeFromForm,
  filterTrades,
  groupTradesByDay,
  displayNumber,
  selectedAccount,
} from '../src/features/trade-records/model.ts'
import { clipboardImages, uploadImages, validateImages } from '../src/apis/uploads.ts'

test('优先显示选中的账户，未选中时显示默认账户', () => {
  const accounts = [
    { id: 1, is_default: false },
    { id: 2, is_default: true },
  ]
  assert.equal(selectedAccount(accounts)?.id, 2)
  assert.equal(selectedAccount(accounts, 1)?.id, 1)
  assert.equal(selectedAccount(accounts, 99)?.id, 2)
  assert.equal(selectedAccount([]), undefined)
})

function form(extra = {}) {
  const data = new FormData()
  const values = {
    contract: '  DCE.jm2705 ',
    lots: '2',
    open_time: '2026-12-11T09:15:01',
    open_price: '1200.12',
    ...extra,
  }
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

test('未平仓的交易保留价格精度，未填盈亏与零盈亏分开显示', () => {
  const trade = tradeFromForm(form(), 'short')
  assert.equal(trade.contract, 'DCE.jm2705')
  assert.equal(trade.direction, 'short')
  assert.equal(trade.lots, 2)
  assert.equal(trade.close_time, null)
  assert.equal(trade.close_price, null)
  assert.equal(trade.open_price, 1200.12)
  assert.equal(trade.fee, 0)
  assert.equal(displayNumber(trade.open_price), '1200.12')
  assert.equal(displayNumber(trade.profit), '—')
  assert.equal(displayNumber(trade.fee), '0.00')
  assert.equal(displayNumber(tradeFromForm(form({ profit: '0' }), 'short').profit), '0.00')
  assert.equal(displayNumber(-123.4), '-123.40')
})

test('拒绝小数手数、无效价格及超过两位小数的价格和金额', () => {
  for (const patch of [
    { lots: '0' },
    { lots: '1.5' },
    { open_price: '0' },
    { open_price: '12.345' },
    { close_time: '2026-12-11T09:15:02', close_price: '12.345' },
    { fee: '-1' },
    { fee: '1.123' },
    { profit: '-0.001' },
    { profit: 'abc' },
  ]) {
    assert.throws(() => tradeFromForm(form(patch), 'short'))
  }
})

test('平仓信息必须成对提供，时间不能早于开仓', () => {
  const close_time = '2026-12-11T09:15:02'
  const close_price = '1195'
  for (const patch of [
    { close_time },
    { close_price },
    { close_time: '2026-12-11T09:15', close_price },
  ]) {
    assert.throws(() => tradeFromForm(form(patch), 'long'), /平仓/)
  }
  const closed = tradeFromForm(
    form({ close_time, close_price, fee: '0.01', profit: '-5.12' }),
    'long',
  )
  assert.equal(closed.profit, -5.12)
  assert.equal(closed.fee, 0.01)
  assert.equal(closed.close_price, 1195)
  assert.equal(displayNumber(closed.close_price), '1195.00')
  assert.equal(closed.close_time, close_time)
})

test('按方向组合筛选合约代码或精确记录 ID', () => {
  const rows = [
    { id: 12, contract: 'DCE.jm2705', direction: 'long' },
    { id: 1, contract: 'FG705', direction: 'short' },
  ]
  assert.deepEqual(filterTrades(rows, ' JM ', 'all'), [rows[0]])
  assert.deepEqual(filterTrades(rows, '1', 'all'), [rows[1]])
  assert.deepEqual(filterTrades(rows, '705', 'short'), [rows[1]])
  assert.deepEqual(filterTrades(rows, 'fg', 'long'), [])
})

test('按开平仓交易日筛选，夜盘跨周归到周一，同一交易日只计一次', () => {
  const open = {
    id: 3,
    contract: 'FG705',
    direction: 'short',
    open_time: '2026-11-02T09:00:00',
    close_time: null,
  }
  const overnight = {
    id: 2,
    contract: 'jm2705',
    direction: 'long',
    open_time: '2026-10-30T21:00:00',
    close_time: '2026-10-31T01:00:00',
  }
  const swing = {
    id: 1,
    contract: 'jm2705',
    direction: 'short',
    open_time: '2026-10-29T10:30:00',
    close_time: '2026-11-02T13:30:00',
  }
  const days = groupTradesByDay([open, overnight, swing])
  assert.equal(days.size, 2)
  assert.deepEqual(days.get('2026-10-29'), [swing])
  const monday = days.get('2026-11-02')
  assert.deepEqual(monday, [open, overnight, swing])
  assert.deepEqual(filterTrades(monday, 'JM', 'short'), [swing])
  assert.deepEqual(filterTrades(monday, '2', 'long'), [overnight])
})

test('批量上传只提交新增的图片，保留已有截图和选择顺序', async (t) => {
  const image = new File(['test'], 'image.png', { type: 'image/png' })
  const saved = { prefix: 'trade-records', id: 'saved.png', name: 'saved.png', size: 4 }
  const first = { prefix: 'trade-records', id: 'first.png', name: 'first.png', size: 4 }
  const second = { prefix: 'trade-records', id: 'second.png', name: 'second.png', size: 4 }
  const fetch = t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(path, '/api/v1/uploads')
    assert.equal(options.body.get('prefix'), 'trade-records')
    assert.equal(options.body.getAll('files').length, 2)
    return Response.json([first, second], { status: 201 })
  })
  assert.deepEqual(await uploadImages([image, saved, image], 'trade-records'), [
    first,
    saved,
    second,
  ])
  assert.deepEqual(await uploadImages([saved], 'trade-records'), [saved])
  assert.match(validateImages([new File([], 'fake.txt', { type: 'text/plain' })]), /PNG/)
  assert.match(validateImages(Array(13).fill(image)), /12/)
  assert.equal(fetch.mock.callCount(), 1)
})

test('剪贴板只提取图片，并为无有效扩展名的图片补充扩展名', () => {
  const png = new File(['png'], 'image', { type: 'image/png' })
  const jpeg = new File(['jpeg'], 'photo.JPEG', { type: 'image/jpeg' })
  const unsupported = new File(['gif'], 'image.gif', { type: 'image/gif' })
  const items = [
    { kind: 'string', type: 'text/plain', getAsFile: () => null },
    ...[png, jpeg, unsupported].map((file) => ({
      kind: 'file',
      type: file.type,
      getAsFile: () => file,
    })),
    { kind: 'file', type: 'image/png', getAsFile: () => null },
  ]
  const images = clipboardImages(items)
  assert.deepEqual(
    images.map((file) => file.name),
    ['粘贴图片.png', 'photo.JPEG', 'image.gif'],
  )
  assert.equal(images[0].type, 'image/png')
  assert.match(validateImages(images), /PNG/)
  assert.equal(validateImages(images.slice(0, 2)), '')
})
