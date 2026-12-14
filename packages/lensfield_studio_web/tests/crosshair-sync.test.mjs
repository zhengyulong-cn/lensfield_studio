import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createCrosshairSync,
  resolveCrosshairBar,
} from '../src/components/chart-workspace/layout/crosshair-sync.ts'

const stamp = (time) => Date.parse(`2026-12-07T${time}+08:00`) / 1000
const candle = (time) => ({ time, open: 10, high: 12, low: 9, close: 11 })

test('short periods align to the containing higher-period candle, including session breaks', () => {
  const bars = [candle(stamp('10:15:00')), candle(stamp('11:00:00')), candle(stamp('11:30:00'))]
  assert.equal(resolveCrosshairBar(bars, stamp('10:20:00'), 300, 1800)?.time, stamp('11:00:00'))
  assert.equal(resolveCrosshairBar(bars, stamp('10:45:00'), 300, 1800)?.time, stamp('11:00:00'))
  assert.equal(resolveCrosshairBar(bars, stamp('10:15:00'), 300, 1800)?.time, stamp('10:15:00'))
  assert.equal(resolveCrosshairBar(bars, stamp('09:00:00'), 300, 1800), null)
  assert.equal(resolveCrosshairBar(bars, stamp('12:00:00'), 300, 1800), null)
})

test('a larger-period endpoint must exist on the smaller chart and cannot jump to another trading day', () => {
  const bars = [candle(stamp('10:05:00')), candle(stamp('10:15:00'))]
  assert.equal(resolveCrosshairBar(bars, stamp('10:10:00'), 1800, 300), null)
  assert.equal(resolveCrosshairBar(bars, stamp('10:15:00'), 1800, 300)?.time, stamp('10:15:00'))
  const earlier = Date.parse('2026-12-04T14:55:00+08:00') / 1000
  assert.equal(resolveCrosshairBar(bars, earlier, 300, 1800), null)
})

function fakeParticipant(id, interval, bars, position = 50) {
  const calls = { set: [], clear: 0, ranges: [], times: [] }
  let handler, leave
  const scale = {
    timeToCoordinate: () => position,
    getVisibleLogicalRange: () => ({ from: 0, to: 100 }),
    width: () => 100,
    coordinateToLogical: () => 150,
    setVisibleLogicalRange: (range) => calls.ranges.push(range),
  }
  const chart = {
    subscribeCrosshairMove: (fn) => {
      handler = fn
    },
    unsubscribeCrosshairMove: () => {
      handler = undefined
    },
    timeScale: () => scale,
    setCrosshairPosition: (...args) => calls.set.push(args),
    clearCrosshairPosition: () => {
      calls.clear++
    },
  }
  const series = { coordinateToPrice: () => 123 }
  const container = {
    addEventListener: (_name, fn) => {
      leave = fn
    },
    removeEventListener: () => {
      leave = undefined
    },
  }
  return {
    id,
    interval,
    chart,
    series,
    container,
    getData: () => bars,
    onCrosshairTime: (time) => calls.times.push(time),
    calls,
    move: (event) => handler(event),
    leave: () => leave(),
  }
}

test('real pointer events synchronize other charts, scroll only if needed, and clear on leave', () => {
  const sync = createCrosshairSync()
  const a = fakeParticipant(1, 300, [candle(stamp('10:20:00'))])
  const b = fakeParticipant(2, 1800, [candle(stamp('10:15:00')), candle(stamp('11:00:00'))], 120)
  const removeA = sync.register(a),
    removeB = sync.register(b)
  a.move({ time: stamp('10:20:00'), point: { x: 5, y: 5 }, paneIndex: 0, sourceEvent: {} })
  assert.deepEqual(a.calls.times, [stamp('10:20:00')])
  assert.deepEqual(b.calls.times, [stamp('11:00:00')])
  assert.deepEqual(b.calls.set[0], [123, stamp('11:00:00'), b.series])
  assert.deepEqual(b.calls.ranges, [{ from: 100, to: 200 }])
  b.move({ time: stamp('11:00:00'), point: { x: 5, y: 5 } })
  assert.equal(a.calls.set.length, 0)
  a.leave()
  assert.equal(b.calls.clear, 1)
  assert.equal(a.calls.times.at(-1), null)
  assert.equal(b.calls.times.at(-1), null)
  removeA()
  removeB()
})

test('single chart follows the cursor across panes and resets over empty space', () => {
  const sync = createCrosshairSync()
  const panel = fakeParticipant(1, 300, [candle(300), candle(600)])
  const remove = sync.register(panel)
  const point = { x: 10, y: 20 }
  panel.move({ time: 300, point, paneIndex: 1, sourceEvent: {} })
  panel.move({ time: 600, point, paneIndex: 1 })
  panel.move({ point, sourceEvent: {} })
  panel.move({ time: 300, point, sourceEvent: {} })
  panel.move({})
  assert.deepEqual(panel.calls.times, [300, 600, null, 300, null])
  remove()
})

test('a missing time on a linked chart clears the previous readout', () => {
  const sync = createCrosshairSync()
  const a = fakeParticipant(1, 300, [candle(300), candle(600)])
  const b = fakeParticipant(2, 300, [candle(300)])
  sync.register(a)
  sync.register(b)
  for (const time of [300, 600]) {
    a.move({ time, point: { x: 0, y: 0 }, sourceEvent: {} })
  }
  assert.deepEqual(b.calls.times, [300, null])
  assert.equal(b.calls.clear, 1)
})
