import type { QueryClient } from '@tanstack/react-query'
import { ApiError, saveJson } from '../../apis/request'
import { mergeCandles } from '../../components/chart-workspace/market'
import type { KlineChartData, LiveCandle } from '../../components/chart-workspace/types'
import { opportunityFeed } from '../chart-data/opportunityFeed'
import { alertsKey, positionsQuery, quoteKey, type MarketSnapshot } from './api'
import { beijingTime, isMonitoring, type Position, type Trigger } from './model'
import { candleSignal, fiveMinuteSignal, stopSignal } from './signals'

export type Notify = (position: Position, reason: string, error?: boolean) => void

// Share each interval between all open positions on this contract.
export function watch(symbol: string, client: QueryClient, notify: Notify) {
  let disposed = false
  let positions: Position[] = []
  const sent = new Map<string, number>()
  const pendingOnce = new Map<number, number>()
  const market: MarketSnapshot = { price: null, status: '连接中' }
  function publish() {
    client.setQueryData(quoteKey(symbol), { ...market })
  }
  const active = (p: Position, kind: Trigger['kind']) =>
    isMonitoring(p, Date.now()) &&
    beijingTime(p.open_time) <= Date.now() &&
    p.conditions.includes(kind)

  async function report(p: Position, trigger: Trigger) {
    const key = p.id + ':' + trigger.kind
    if (pendingOnce.get(p.id) === p.revision || (sent.get(key) ?? 0) >= trigger.bar_time) return
    sent.set(key, trigger.bar_time)
    if (p.frequency === 'once') pendingOnce.set(p.id, p.revision)
    let result: { accepted: boolean; refresh: boolean }
    try {
      result = await saveJson<typeof result>('/positions/' + p.id + '/alerts', 'POST', {
        ...trigger,
        revision: p.revision,
      })
    } catch (error) {
      if (disposed) return
      if (error instanceof ApiError && [404, 409].includes(error.status)) {
        void client.invalidateQueries({ queryKey: positionsQuery.queryKey })
        return
      }
      notify(p, '警报保存失败 · ' + trigger.reason, true)
      // Back off before allowing another attempt on this candle.
      setTimeout(() => {
        if (sent.get(key) === trigger.bar_time) sent.delete(key)
        if (pendingOnce.get(p.id) === p.revision) pendingOnce.delete(p.id)
      }, 5000)
      return
    }
    if (result.refresh) void client.invalidateQueries({ queryKey: positionsQuery.queryKey })
    if (result.accepted) {
      void client.invalidateQueries({ queryKey: alertsKey })
      if (!disposed && positions.some((row) => row.id === p.id)) notify(p, trigger.reason)
    } else if (pendingOnce.get(p.id) === p.revision) pendingOnce.delete(p.id)
  }
  function priceChanged(price: number, time: number | null) {
    market.price = price
    publish()
    if (time === null) return
    for (const p of positions) {
      if (!active(p, 'stop') || time * 1000 < beijingTime(p.open_time)) continue
      const trigger = stopSignal(p, price, time)
      if (trigger) void report(p, trigger)
    }
  }
  function subscribe(interval: 300 | 1800) {
    const five = interval === 300
    const kind = five ? 'structure' : 'candle'
    let history: KlineChartData[] = []
    let live: LiveCandle | null = null
    let status = '连接中'
    let error = ''
    return opportunityFeed(
      symbol,
      interval,
      (update) => {
        // Wait for the newly completed bar before evaluating the next one.
        // Stop prices still use every quote while the history request is in flight.
        if (update.refreshing) {
          history = []
          live = null
          return
        }
        if (update.history) {
          history = update.history
          if (five && market.price === null) market.price = history.at(-1)?.close ?? null
        }
        if (update.live !== undefined) live = update.live
        if (update.status) status = update.status
        if (update.error !== undefined) error = update.error
        market[five ? 'status' : 'thirtyStatus'] =
          error || (live && !history.length ? '等待历史 K 线' : status)
        if (five && update.live)
          priceChanged(update.live.candle.close, Number(update.live.candle.time) - 1)
        else publish()
        if (!live || !history.length || error || !positions.some((p) => active(p, kind))) return
        const time = Number(live.candle.time)
        if (Number(history.at(-1)?.time) > time) return
        const bars = mergeCandles(history, live)
        const signal = five ? fiveMinuteSignal(bars) : candleSignal(bars)
        if (!signal) return
        for (const p of positions) {
          if (
            p.direction !== signal.against ||
            !active(p, kind) ||
            time * 1000 < beijingTime(p.open_time)
          )
            continue
          void report(p, {
            kind,
            bar_time: live.bucketStart ?? time,
            price: live.candle.close,
            reason: signal.reason,
          })
        }
      },
      five ? priceChanged : undefined,
    )
  }
  publish()
  const five = subscribe(300)
  let thirty: (() => void) | undefined
  let expiryTimer: ReturnType<typeof setTimeout> | undefined
  function configure(next: Position[]) {
    positions = next
    clearTimeout(expiryTimer)
    const expiry = Math.max(
      ...positions.filter((p) => active(p, 'candle')).map((p) => beijingTime(p.expires_at)),
    )
    if (expiry > Date.now()) {
      thirty ??= subscribe(1800)
      expiryTimer = setTimeout(() => configure(positions), expiry - Date.now() + 1)
    } else if (thirty) {
      thirty()
      thirty = undefined
      delete market.thirtyStatus
      publish()
    }
  }
  return {
    configure,
    dispose() {
      disposed = true
      clearTimeout(expiryTimer)
      five()
      thirty?.()
    },
  }
}
