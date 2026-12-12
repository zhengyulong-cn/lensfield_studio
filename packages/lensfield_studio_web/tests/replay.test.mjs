import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  startReplay,
  advanceReplay,
  rewindReplay,
} from '../src/components/chart-workspace/replay/replay.ts'
import { calculateEma } from '../src/components/chart-workspace/chart/indicators/ema.ts'

const candle = (time, close) => ({ time, open: close, high: close, low: close, close })

test('replay freezes the data and starts with the selected candle visible', () => {
  const live = [candle(1, 10), candle(2, 12), candle(3, 500)]
  const replay = startReplay(live, 1)
  live[1].close = 1000
  live.push(candle(4, 600))
  const visible = replay.candles.slice(0, replay.index + 1)
  assert.deepEqual(
    visible.map((item) => item.close),
    [10, 12],
  )
  assert.equal(replay.candles.length, 3)
  assert.deepEqual(
    calculateEma(visible, 2).map((item) => item.time),
    [1, 2],
  )
  assert.throws(() => startReplay(live, -1), RangeError)
  assert.throws(() => startReplay(live, live.length), RangeError)
})

test('automatic and manual stepping stop at the snapshot end', () => {
  const initial = { ...startReplay([candle(1, 1), candle(2, 2), candle(3, 3)], 0), playing: true }
  const next = advanceReplay(initial)
  assert.equal(next.index, 1)
  assert.equal(next.playing, true)
  assert.equal(calculateEma(next.candles.slice(0, next.index + 1), 2).length, 2)
  const last = advanceReplay(next)
  assert.equal(last.index, 2)
  assert.equal(last.playing, false)
  assert.equal(advanceReplay(last).index, 2)
  assert.equal(advanceReplay(initial, true).playing, false)
})

test('stepping back pauses playback, updates indicator input, and stops at the first candle', () => {
  const candles = [candle(1, 1), candle(2, 2), candle(3, 3)]
  const previous = rewindReplay({ ...startReplay(candles, 2), playing: true })
  assert.equal(previous.index, 1)
  assert.equal(previous.playing, false)
  assert.deepEqual(
    calculateEma(previous.candles.slice(0, previous.index + 1), 2).map((point) => point.time),
    [1, 2],
  )
  const first = rewindReplay(previous)
  assert.equal(first.index, 0)
  assert.equal(rewindReplay(first).index, 0)
  assert.equal(advanceReplay(first, true).index, 1)
})
