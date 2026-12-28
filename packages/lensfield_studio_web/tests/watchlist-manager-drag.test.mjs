import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moveDraftContract } from '../src/components/chart-workspace/watchlist/manager-drag.ts'

test('同列表按插入位置排序，跨列表移动保留其他合约顺序', () => {
  const initial = [
    { id: 1, name: 'A', symbols: ['a', 'b', 'c'] },
    { id: 2, name: 'B', symbols: ['d'] },
    { id: 3, name: 'C', symbols: [] },
  ]
  assert.deepEqual(moveDraftContract(initial, 1, 'a', 1, 3)[0].symbols, ['b', 'c', 'a'])
  assert.deepEqual(moveDraftContract(initial, 1, 'c', 1, 0)[0].symbols, ['c', 'a', 'b'])
  const moved = moveDraftContract(initial, 1, 'b', 2, 0)
  assert.deepEqual(moved[0].symbols, ['a', 'c'])
  assert.deepEqual(moved[1].symbols, ['b', 'd'])
  assert.deepEqual(moveDraftContract(initial, 1, 'a', 3, 0)[2].symbols, ['a'])
  assert.deepEqual(initial[0].symbols, ['a', 'b', 'c'])
})

test('目标列表已有合约或拖放目标失效时保留原列表', () => {
  const lists = [
    { id: 1, name: 'A', symbols: ['a'] },
    { id: 2, name: 'B', symbols: ['a'] },
  ]
  assert.equal(moveDraftContract(lists, 1, 'a', 2, 0), lists)
  assert.equal(moveDraftContract(lists, 1, 'missing', 2, 0), lists)
  assert.equal(moveDraftContract(lists, 1, 'a', 3, 0), lists)
})

test('合约可以跨列表移动后立即移回，原始数据保持不变', () => {
  const initial = [
    { id: 1, name: 'A', symbols: ['a', 'b'] },
    { id: 2, name: 'B', symbols: ['c'] },
  ]
  const moved = moveDraftContract(initial, 1, 'a', 2, 1)
  const returned = moveDraftContract(moved, 2, 'a', 1, 0)
  assert.deepEqual(returned, initial)
})
