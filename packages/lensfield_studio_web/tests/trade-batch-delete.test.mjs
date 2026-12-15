import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deleteTrades } from '../src/features/trade-records/batch-delete.ts'

test('batch delete reports individual failures and limits concurrent requests', async (t) => {
  let active = 0
  let peak = 0
  const requested = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.method, 'DELETE')
    const id = Number(url.split('/').at(-1))
    assert.match(url, /^\/api\/v1\/accounts\/42\/trade-records\//)
    requested.push(id)
    active++
    peak = Math.max(peak, active)
    await new Promise((resolve) => setTimeout(resolve, 5))
    active--
    if (id === 3) return Response.json({ message: '删除失败' }, { status: 500 })
    return new Response(null, { status: 204 })
  })
  const result = await deleteTrades(42, [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(requested.sort(), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(result.deleted.sort(), [1, 2, 4, 5, 6, 7])
  assert.deepEqual(result.failed, [{ id: 3, message: '删除失败' }])
  assert.equal(peak, 5)
})
