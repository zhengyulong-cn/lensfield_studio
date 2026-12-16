import { contractRef } from '../../components/chart-workspace/watchlists'
import type { OpportunityFeed } from '../../components/chart-workspace/types'
import { normalizeKline } from './kline'
import { fetchKlines } from './useChartMarketData'
import { canReconnect } from '../auth/session'

// Limit concurrent history requests when a large watchlist is scanned.
let running = 0
const pending: (() => void)[] = []
async function withSlot<T>(operation: () => Promise<T>): Promise<T> {
  if (running >= 6) await new Promise<void>((resolve) => pending.push(resolve))
  running++
  try {
    return await operation()
  } finally {
    running--
    pending.shift()?.()
  }
}

export function opportunityFeed(
  symbol: string,
  interval: number,
  onUpdate: Parameters<OpportunityFeed>[2],
  onQuote?: (price: number, time: number | null) => void,
) {
  let stopped = false
  let socket: WebSocket | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let version = 0
  let connectedBefore = false
  const controller = new AbortController()
  async function history() {
    const current = ++version
    if (current > 1) onUpdate({ refreshing: true })
    try {
      const [rows, closedHistory] = await withSlot(() =>
        Promise.all([
          fetchKlines(symbol, interval, controller.signal),
          interval === 1800
            ? fetchKlines(symbol, interval, controller.signal, true)
            : Promise.resolve(undefined),
        ]),
      )
      if (!stopped && current === version) onUpdate({ history: rows, closedHistory, error: '' })
    } catch (error) {
      if (!stopped && current === version)
        onUpdate({ error: error instanceof Error ? error.message : '行情加载失败' })
    }
  }
  function connect() {
    if (stopped) return
    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const current = new WebSocket(
      `${scheme}//${location.host}/api/v1/futures/stream?${new URLSearchParams({ ...contractRef(symbol), interval_seconds: String(interval) })}`,
    )
    socket = current
    // The server sends a cached quote before the initial status on every connection.
    let initialized = false
    current.onopen = () => {
      if (stopped) {
        current.close()
        return
      }
      if (connectedBefore) void history()
      connectedBefore = true
      onUpdate({ status: '等待实时行情' })
    }
    current.onmessage = (event) => {
      if (stopped) return
      try {
        const message = JSON.parse(event.data)
        if (message.type === 'status') initialized = true
        if (onQuote && (message.type === 'tick' || message.type === 'quote')) {
          const time = Date.parse(message.time) / 1000
          if (Number.isFinite(message.last_price) && message.last_price > 0)
            onQuote(message.last_price, initialized && Number.isFinite(time) ? time : null)
        } else if (message.type === 'kline') {
          const candle = normalizeKline(message.data)
          if (!candle) return
          const parsed =
            typeof message.data.bucket_start === 'string'
              ? Date.parse(message.data.bucket_start) / 1000
              : NaN
          onUpdate({
            live: { candle, bucketStart: Number.isFinite(parsed) ? parsed : null },
            status: '实时',
          })
        } else if (message.type === 'completed') {
          // Keep the last live value until the authoritative history arrives.
          void history()
        } else if (
          message.type === 'status' &&
          ['gap', 'sync_required', 'disconnected', 'resync_required'].includes(message.status)
        ) {
          onUpdate({
            live: null,
            status: message.status === 'sync_required' ? '未开启采集或未同步' : '行情不连续',
          })
        }
      } catch {
        /* Ignore malformed messages. */
      }
    }
    current.onclose = async () => {
      if (stopped) return
      if ((await canReconnect()) && !stopped) {
        onUpdate({ live: null, status: '连接断开，重连中' })
        timer = setTimeout(connect, 3000)
      }
    }
  }
  void history()
  connect()
  return () => {
    stopped = true
    controller.abort()
    if (timer) clearTimeout(timer)
    if (socket?.readyState === WebSocket.OPEN) socket.close()
  }
}
