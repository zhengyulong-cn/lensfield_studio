import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { UTCTimestamp } from 'lightweight-charts'
import { contractRef } from '../../components/chart-workspace/watchlists'
import type {
  ChartMarketData,
  KlineChartData,
  LiveCandle,
} from '../../components/chart-workspace/types'

type ApiKline = {
  date_time: string
  open: number | string
  high: number | string
  low: number | string
  close: number | string
}

async function fetchKlines(
  symbol: string,
  interval: number,
  signal: AbortSignal,
): Promise<KlineChartData[]> {
  const params = new URLSearchParams({
    ...contractRef(symbol),
    interval_seconds: String(interval),
    data_length: '1000',
  })
  const response = await fetch(`/api/v1/futures/klines?${params}`, { signal })
  if (!response.ok) throw new Error(`行情请求失败（${response.status}）`)
  const rows: ApiKline[] = await response.json()
  const byTime = new Map<number, KlineChartData>()
  for (const row of rows) {
    const time = Math.floor(Date.parse(row.date_time) / 1000)
    const open = Number(row.open),
      high = Number(row.high),
      low = Number(row.low),
      close = Number(row.close)
    if ([time, open, high, low, close].every(Number.isFinite))
      byTime.set(time, { time: time as UTCTimestamp, open, high, low, close })
  }
  return [...byTime.entries()].sort(([a], [b]) => a - b).map(([, candle]) => candle)
}

type StreamState = { key: string; live: LiveCandle | null; status: string; price: number | null }
export function useChartMarketData(symbol: string, interval: number): ChartMarketData {
  const key = JSON.stringify([symbol, interval])
  const [stream, setStream] = useState<StreamState>({
    key,
    live: null,
    status: '连接中',
    price: null,
  })
  const query = useQuery({
    queryKey: ['klines', symbol, interval, 1000],
    queryFn: ({ signal }) => fetchKlines(symbol, interval, signal),
  })
  const hasData = Boolean(query.data?.length)
  const refetch = query.refetch
  useEffect(() => {
    if (!hasData) return
    let stopped = false
    let socket: WebSocket | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const update = (patch: Partial<Omit<StreamState, 'key'>>) =>
      setStream((previous) => ({
        ...(previous.key === key ? previous : { key, live: null, status: '连接中', price: null }),
        ...patch,
      }))
    function connect() {
      if (stopped) return
      const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const current = new WebSocket(
        `${scheme}//${location.host}/api/v1/futures/stream?${new URLSearchParams({ ...contractRef(symbol), interval_seconds: String(interval) })}`,
      )
      socket = current
      current.onopen = () => {
        if (stopped) current.close()
      }
      current.onmessage = (event) => {
        if (stopped) return
        const message = JSON.parse(event.data)
        if (message.type === 'tick' || message.type === 'quote')
          update({ price: message.last_price })
        if (message.type === 'status') {
          if (['gap', 'sync_required', 'disconnected', 'resync_required'].includes(message.status))
            update({ live: null, status: '行情不连续，请手动同步' })
          else if (message.status === 'waiting_boundary') update({ status: '等待行情更新' })
        }
        if (message.type === 'kline') {
          const row = message.data
          const candle = {
            time: Math.floor(Date.parse(row.date_time) / 1000) as UTCTimestamp,
            open: Number(row.open),
            high: Number(row.high),
            low: Number(row.low),
            close: Number(row.close),
          }
          const bucketStart =
            typeof row.bucket_start === 'string'
              ? Math.floor(Date.parse(row.bucket_start) / 1000)
              : null
          update({
            live: {
              candle,
              bucketStart:
                bucketStart !== null && Number.isFinite(bucketStart) ? bucketStart : null,
            },
            status: '实时更新',
          })
        } else if (message.type === 'completed') {
          update({ live: null })
          void refetch()
        }
      }
      current.onclose = () => {
        if (!stopped) {
          update({ status: '已断开，重连中' })
          timer = setTimeout(connect, 3000)
        }
      }
    }
    connect()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      if (socket?.readyState === WebSocket.OPEN) socket.close()
    }
  }, [symbol, interval, key, hasData, refetch])
  const current = stream.key === key ? stream : { live: null, status: '连接中', price: null }
  return {
    history: query.data ?? [],
    live: current.live,
    status: current.status,
    price: current.price,
    pending: query.isPending,
    fetching: query.isFetching,
    error: query.isError,
    retry: () => {
      void refetch()
    },
  }
}
