import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  filterContracts,
  mergeContracts,
  selectionState,
  toggleSelection,
} from '../src/features/data-management/contracts.ts'
import { updateInBatches } from '../src/features/data-management/batch-update.ts'

const ref = (exchange, contract) => ({ exchange, contract })
const instruments = [
  { ...ref('DCE', 'jm2701'), contractName: '焦煤', price_tick: '0.50', tick_value: '30.00' },
  { ...ref('CZCE', 'FG701'), contractName: '玻璃', price_tick: '1.00', tick_value: '20.00' },
]
const stats = [
  {
    ...ref('DCE', 'jm2701'),
    count: 12,
    first: '2026-01-01',
    last: '2026-01-02',
    realtime_enabled: true,
  },
  {
    ...ref('SHFE', 'old'),
    count: 7,
    first: '2026-01-01',
    last: '2026-01-02',
    realtime_enabled: null,
  },
]
const lists = [
  { id: 1, name: '甲', contracts: [ref('DCE', 'jm2701'), ref('DCE', 'other')] },
  { id: 2, name: '乙', contracts: [ref('DCE', 'jm2701'), ref('CZCE', 'FG701')] },
]

test('merge keeps unsynchronized, historical-only and watchlist-only contracts', () => {
  const rows = mergeContracts(instruments, stats, lists)
  assert.equal(rows.length, 4)
  const glass = rows.find((row) => row.contract === 'FG701')
  assert.deepEqual(
    [glass.name, glass.count, glass.first, glass.last, glass.realtimeEnabled, glass.hasInstrument],
    ['玻璃', 0, null, null, false, true],
  )
  const jm = rows.find((row) => row.contract === 'jm2701')
  assert.deepEqual(
    [jm.count, jm.priceTick, jm.tickValue, jm.realtimeEnabled],
    [12, '0.50', '30.00', true],
  )
  const old = rows.find((row) => row.contract === 'old')
  assert.equal(old.hasInstrument, false)
  assert.equal(old.count, 7)
  assert.equal(rows.find((row) => row.contract === 'other').count, 0)
})

test('search, nonzero K lines and multiple watchlist filters combine by intersection', () => {
  const rows = mergeContracts(instruments, stats, lists)
  assert.deepEqual(
    filterContracts(rows, ' dce.JM27 ', false, null).map((r) => r.contract),
    ['jm2701'],
  )
  assert.deepEqual(
    filterContracts(rows, '焦煤', false, null).map((row) => row.contract),
    ['jm2701'],
  )
  assert.deepEqual(
    filterContracts(rows, 'fg', false, null).map((row) => row.contract),
    ['FG701'],
  )
  assert.deepEqual(
    filterContracts(
      rows,
      '',
      true,
      lists.flatMap((list) =>
        list.contracts.map((item) => JSON.stringify([item.exchange, item.contract])),
      ),
    ).map((row) => row.contract),
    ['jm2701'],
  )
  assert.deepEqual(
    filterContracts(
      rows,
      '',
      false,
      lists[1].contracts.map((item) => JSON.stringify([item.exchange, item.contract])),
    ).map((row) => row.contract),
    ['FG701', 'jm2701'],
  )
  assert.deepEqual(
    filterContracts(rows, '', false, [JSON.stringify(['CZCE', 'FG701'])]).map(
      (row) => row.contract,
    ),
    ['FG701'],
  )
  assert.equal(filterContracts(rows, '', false, []).length, 0)
  assert.equal(filterContracts(rows, 'none', false, null).length, 0)
})

test('group and filtered selections share contracts and preserve hidden selections', () => {
  const previous = new Set(['hidden', 'a'])
  const group = ['a', 'b']
  assert.deepEqual(selectionState(group, previous), { checked: 'indeterminate', count: 1 })
  const selected = toggleSelection(previous, group, true)
  assert.deepEqual(selectionState(group, selected), { checked: true, count: 2 })
  assert.deepEqual(selectionState(['b', 'c'], selected), { checked: 'indeterminate', count: 1 })
  assert.deepEqual(toggleSelection(selected, group, false), new Set(['hidden']))
  assert.deepEqual(previous, new Set(['hidden', 'a']))
  assert.deepEqual(selectionState([], selected), { checked: false, count: 0 })
})

test('zero K lines always display realtime as off even when stale backend data says enabled', () => {
  const rows = mergeContracts(
    instruments,
    [{ ...ref('DCE', 'jm2701'), count: 0, first: null, last: null, realtime_enabled: true }],
    [],
  )
  assert.equal(rows.find((row) => row.contract === 'jm2701').realtimeEnabled, false)
})

test('an inactive contract with stored K lines keeps its metadata and realtime setting', () => {
  const rows = mergeContracts(
    [],
    [
      {
        ...ref('SHFE', 'old'),
        count: 3,
        first: '2026-01-01',
        last: '2026-01-02',
        realtime_enabled: true,
        contractName: '旧合约',
        price_tick: '2.00',
        tick_value: '20.00',
      },
    ],
    [],
  )
  assert.deepEqual(
    [
      rows[0].name,
      rows[0].priceTick,
      rows[0].tickValue,
      rows[0].hasInstrument,
      rows[0].realtimeEnabled,
    ],
    ['旧合约', '2.00', '20.00', true, true],
  )
})

test('bulk updates split at the API limit and retain per-contract failures', async () => {
  const keys = Array.from({ length: 201 }, (_, i) => JSON.stringify(['DCE', `c${i}`]))
  const batches = [],
    progress = []
  const result = await updateInBatches(
    keys,
    async (items) => {
      batches.push(items.length)
      if (items.length === 1) throw new Error('网络失败')
      return items
        .slice(0, -1)
        .map((item, index) => (index === 0 ? { ...item, error: '同步失败' } : item))
    },
    (done, total) => progress.push([done, total]),
  )
  assert.deepEqual(batches, [200, 1])
  assert.deepEqual(progress, [
    [200, 201],
    [201, 201],
  ])
  assert.equal(result.succeeded, 198)
  assert.equal(result.failures.length, 3)
  assert.match(result.failures[0], /同步失败/)
  assert.match(result.failures[1], /未返回结果/)
  assert.match(result.failures[2], /网络失败/)
})
