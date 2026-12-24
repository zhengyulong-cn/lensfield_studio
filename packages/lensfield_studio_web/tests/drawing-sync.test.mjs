import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DrawingSync } from '../src/components/chart-workspace/drawing/sync.ts'

Object.defineProperty(globalThis, 'localStorage', {
  value: undefined,
  writable: true,
  configurable: true,
})
Object.defineProperty(globalThis, 'location', {
  value: undefined,
  writable: true,
  configurable: true,
})

test('绘图加载、合并保存、断线恢复和未确认变更重试', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const storage = new Map()
  context.mock.property(globalThis, 'localStorage', {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  })
  context.mock.property(globalThis, 'location', { protocol: 'http:', host: 'localhost' })
  const sockets = []
  class Socket {
    static OPEN = 1
    readyState = 0
    sent = []
    constructor(url) {
      this.url = url
      sockets.push(this)
    }
    send(message) {
      this.sent.push(JSON.parse(message))
    }
    open() {
      this.readyState = 1
      this.onopen()
    }
    receive(message) {
      this.onmessage({ data: JSON.stringify(message) })
    }
    close() {
      this.readyState = 3
      this.onclose?.({ code: 1006 })
    }
  }
  context.mock.property(globalThis, 'WebSocket', Socket)
  let snapshot
  const client = new DrawingSync((value) => {
    snapshot = value
  })
  const symbol = '["DCE","jm2705"]'
  const drawing = { id: 'a', symbol, period: 300, crossPeriod: true }
  client.start()
  client.select(symbol)
  assert.equal(snapshot.readySymbols.includes(symbol), false)
  sockets[0].open()
  assert.equal(sockets[0].url, 'ws://localhost/api/v1/drawings/stream')
  const load = sockets[0].sent[0]
  sockets[0].receive({ type: 'load', requestId: load.requestId, symbol, drawings: [] })
  assert.equal(snapshot.readySymbols.includes(symbol), true)
  client.replace(symbol, [drawing])
  client.replace(symbol, [{ ...drawing, style: { borderWidth: 3 } }])
  assert.equal(sockets[0].sent.length, 1)
  context.mock.timers.tick(1200)
  const save = sockets[0].sent[1]
  assert.equal(save.drawings[0].style.borderWidth, 3)
  client.replace(symbol, [])
  sockets[0].receive({ type: 'save', requestId: save.requestId, symbol })
  const deletion = sockets[0].sent[2]
  assert.deepEqual(deletion.drawings, [])
  assert.ok(storage.size)
  sockets[0].close()
  context.mock.timers.tick(3000)
  sockets[1].open()
  const retry = sockets[1].sent[0]
  assert.deepEqual(retry.drawings, [])
  sockets[1].receive({ type: 'save', requestId: retry.requestId, symbol })
  assert.equal(storage.size, 0)
  assert.equal(snapshot.status, 'saved')
  client.stop()
})

test('刷新后恢复本地未确认的绘图', (context) => {
  const symbol = '["DCE","jm2705"]'
  const pending = { [symbol]: { revision: 'rev', drawings: [{ id: 'one', symbol }] } }
  const storage = new Map([['lensfield.pending-drawings.v1', JSON.stringify(pending)]])
  context.mock.property(globalThis, 'localStorage', {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  })
  let snapshot
  const client = new DrawingSync((value) => {
    snapshot = value
  })
  client.select(symbol)
  assert.equal(snapshot.drawings[0].id, 'one')
  assert.ok(snapshot.readySymbols.includes(symbol))
  client.stop()
})

test('本地缓存不可写时保留绘图并显示失败提示', (context) => {
  const symbol = '["DCE","jm2705"]'
  const pending = { [symbol]: { revision: 'rev', drawings: [] } }
  context.mock.property(globalThis, 'localStorage', {
    getItem: () => JSON.stringify(pending),
    setItem: () => {
      throw Error('storage full')
    },
    removeItem: () => {},
  })
  let snapshot
  const client = new DrawingSync((value) => {
    snapshot = value
  })
  client.select(symbol)
  client.replace(symbol, [{ id: 'one', symbol }])
  assert.equal(snapshot.drawings[0].id, 'one')
  assert.equal(snapshot.status, 'error')
  assert.match(snapshot.message, /本地待同步/)
  client.stop()
})
