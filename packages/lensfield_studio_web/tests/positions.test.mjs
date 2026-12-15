import test from 'node:test'
import assert from 'node:assert/strict'
import {
  stopSignal,
  candleSignal,
  structureSignal,
  fiveMinuteSignal,
} from '../src/features/positions/signals.ts'
import { floatingProfit, isMonitoring } from '../src/features/positions/model.ts'

test('5F detection follows the chart developing segment for mirrored trends and flat extremes', () => {
  function series(sign, drift, length) {
    const bars = []
    for (let i = 0; i < length; i++) {
      const close = 500 + sign * (10 * Math.sin((i * Math.PI) / 12) + drift * i)
      const open = bars.at(-1)?.close ?? close
      bars.push({
        time: i * 300,
        open,
        close,
        high: Math.max(close, open) + 0.5,
        low: Math.min(close, open) - 0.5,
      })
    }
    return bars
  }
  assert.deepEqual(fiveMinuteSignal(series(1, 0.1, 140)), {
    against: 'short',
    reason: '5F 多头结构 · L1<L2<L3 & H1<H2',
  })
  assert.deepEqual(fiveMinuteSignal(series(-1, 0.1, 140)), {
    against: 'long',
    reason: '5F 空头结构 · H1>H2>H3 & L1>L2',
  })
  assert.deepEqual(fiveMinuteSignal(series(1, 0, 129)), {
    against: 'long',
    reason: '5F 多头受阻 · H1=H2 & H2=H3',
  })
  assert.deepEqual(fiveMinuteSignal(series(-1, 0, 129)), {
    against: 'short',
    reason: '5F 空头受阻 · L1=L2 & L2=L3',
  })
})

const short = {
  direction: 'short',
  lots: 2,
  cost: 1205,
  stop_price: 1214.5,
  price_tick: 0.5,
  tick_value: 30,
}
const long = { ...short, direction: 'long', stop_price: 1190 }

test('stop prices are inclusive and use the current five minute bar end', () => {
  assert.equal(stopSignal(short, 1214, 600), null)
  assert.equal(stopSignal(short, 1214.5, 600).bar_time, 900)
  assert.equal(stopSignal(short, 1215, 899.9).bar_time, 900)
  assert.equal(stopSignal(short, 1215, 900).bar_time, 1200)
  assert.equal(stopSignal(long, 1191, 600), null)
  assert.equal(stopSignal(long, 1190, 600).kind, 'stop')
  assert.equal(stopSignal(long, 1189, 600).kind, 'stop')
})

test('floating P&L uses direction, lots and amount per tick', () => {
  assert.equal(floatingProfit(short, 1214.5), -1140)
  assert.equal(floatingProfit(long, 1214.5), 1140)
  assert.equal(floatingProfit({ ...short, price_tick: null }, 1205), null)
  assert.equal(floatingProfit(long, null), null)
})

test('monitor stops at Beijing expiry, when disabled or closed', () => {
  const row = { enabled: true, expires_at: '2026-12-17T10:00:00' }
  const expiry = Date.parse('2026-12-17T02:00:00Z')
  assert.equal(isMonitoring(row, expiry - 1), true)
  assert.equal(isMonitoring(row, expiry), false)
  assert.equal(isMonitoring({ ...row, enabled: false }, expiry - 1), false)
  assert.equal(isMonitoring({ ...row, closed_at: '2026-12-16T00:00:00' }, expiry - 1), false)
})

test('30F engulfing and long shadows check only the latest bar, ignoring conflicts', () => {
  const down = { open: 11, close: 10, high: 11, low: 10 }
  const up = { open: 10, close: 11, high: 11, low: 10 }
  assert.equal(candleSignal([down, { ...up, high: 12, close: 12 }]).against, 'short')
  assert.equal(candleSignal([up, { ...down, low: 9, close: 9 }]).against, 'long')
  const history = Array(149).fill(up)
  assert.equal(candleSignal([...history, { ...up, low: 7 }]).against, 'short')
  assert.equal(candleSignal([...history, { ...up, high: 14 }]).against, 'long')
  assert.equal(candleSignal([...history, { ...up, high: 14, low: 7 }]), null)
  assert.equal(candleSignal([...history, up]), null)
})

test('5F reversal and resistance signals mirror long and short positions', () => {
  assert.equal(fiveMinuteSignal([]), null)
  for (const pattern of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const bull = structureSignal({ kind: -1, pattern })
    const bear = structureSignal({ kind: 1, pattern })
    assert.equal(bull.against, 'short')
    assert.equal(bear.against, 'long')
    assert.match(bull.reason, [5, 7, 8].includes(pattern) ? /空头受阻/ : /多头结构/)
    assert.match(bear.reason, [5, 7, 8].includes(pattern) ? /多头受阻/ : /空头结构/)
  }
})
