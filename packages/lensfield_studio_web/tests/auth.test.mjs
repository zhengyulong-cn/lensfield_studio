import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError, request, saveJson, setCsrfToken } from '../src/apis/request.ts'

test('同源请求携带会话，只给写操作附加 CSRF，保留上传表单', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, ...options })
    return new Response(null, { status: 204 })
  })
  t.after(() => setCsrfToken(null))
  setCsrfToken('session-token')
  await request('/accounts')
  await saveJson('/watchlists', 'POST', { name: '自选' })
  const form = new FormData()
  form.append('files', new Blob(['test']), 'image.png')
  await request('/uploads', { method: 'POST', body: form })
  setCsrfToken(null)
  await request('/auth/logout', { method: 'POST' })

  assert.equal(calls[0].path, '/api/v1/accounts')
  assert.ok(calls.every((call) => call.credentials === 'same-origin'))
  assert.deepEqual(
    calls.map((call) => call.headers.get('X-CSRF-Token')),
    [null, 'session-token', 'session-token', null],
  )
  assert.equal(calls[1].headers.get('Content-Type'), 'application/json')
  assert.equal(calls[2].headers.has('Content-Type'), false)
  assert.equal(calls[2].body, form)
})

test('会话失效时通知工作台重新校验，登录失败时保留登录表单', async (t) => {
  globalThis.window = new EventTarget()
  t.after(() => {
    delete globalThis.window
  })
  let checks = 0
  window.addEventListener('lensfield:check-session', () => checks++)
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: 'session_invalid', message: '请重新登录' }, { status: 401 }),
  )
  await assert.rejects(request('/auth/login', { method: 'POST' }), ApiError)
  assert.equal(checks, 0)
  await assert.rejects(request('/watchlists'), { status: 401, code: 'session_invalid' })
  assert.equal(checks, 1)
})
