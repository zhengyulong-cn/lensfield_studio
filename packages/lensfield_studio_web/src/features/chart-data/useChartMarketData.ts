import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { contractRef } from '../../components/chart-workspace/watchlists'
import { normalizeKline } from './kline'
import type { ApiKline } from './kline'
import { request } from '../../apis/request'
import { canReconnect } from '../auth/session'
import type { Trade } from '../trade-records/model'
import type { TradeReview } from '../../components/chart-workspace/review/review'
import { mapOtherReviews } from './review-mapping'
import type {
  ChartMarketData,
  KlineChartData,
  LiveCandle,
} from '../../components/chart-workspace/types'

export async function fetchKlines(
  symbol: string,
  interval: number,
  signal: AbortSignal,
  completeOnly = false,
): Promise<KlineChartData[]> {
  const params = new URLSearchParams({
    ...contractRef(symbol),
    interval_seconds: String(interval),
    data_length: '1000',
  })
  if (completeOnly) params.set('complete_only', 'true')
  const rows = await request<ApiKline[]>(`/futures/klines?${params}`, { signal })
  return normalizeHistory(rows)
}

function normalizeHistory(rows: ApiKline[]) {
  const byTime = new Map<number, KlineChartData>()
  for (const row of rows) {
    const candle = normalizeKline(row)
    if (candle) byTime.set(Number(candle.time), candle)
  }
  return [...byTime.entries()].sort(([a], [b]) => a - b).map(([, candle]) => candle)
}

type History = Pick<ChartMarketData, 'history' | 'review'> & { baseTimes?: number[] }

async function fetchReview(
  symbol: string,
  interval: number,
  trade: Trade,
  signal: AbortSignal,
  rangeStart?: string,
  rangeEnd?: string,
): Promise<History> {
  const params = new URLSearchParams({
    ...contractRef(symbol),
    interval_seconds: String(interval),
    open_time: trade.open_time,
  })
  if (trade.close_time) params.set('close_time', trade.close_time)
  if (rangeStart) params.set('range_start', rangeStart)
  if (rangeEnd) params.set('range_end', rangeEnd)
  const window = await request<{
    candles: ApiKline[]
    open_bar: string | null
    close_bar: string | null
    base_times: string[]
  }>(`/futures/klines/review?${params}`, { signal })
  const history = normalizeHistory(window.candles)
  function fill(time: string | null, price: number | null) {
    if (!time || price === null) return null
    const end = Date.parse(time) / 1000
    const index = history.findIndex((bar) => bar.time === end)
    return index < 0 ? null : { index, price }
  }
  const review: TradeReview = {
    id: trade.id,
    direction: trade.direction,
    open: fill(window.open_bar, trade.open_price),
    close: fill(window.close_bar, trade.close_price),
    closed: trade.close_time !== null,
  }
  return { history, review, baseTimes: window.base_times.map((time) => Date.parse(time) / 1000) }
}

type StreamState = { key: string; live: LiveCandle | null; status: string; price: number | null }
export function useChartMarketData(
  symbol: string,
  interval: number,
  enabled = true,
  trade?: Trade,
  reviewTrades?: Trade[],
): ChartMarketData {
  const streaming = enabled && !trade
  const [activation, setActivation] = useState({ streaming, version: 0 })
  const version = activation.streaming === streaming ? activation.version : activation.version + 1
  if (activation.streaming !== streaming) setActivation({ streaming, version })
  const key = JSON.stringify([symbol, interval, version])
  const [stream, setStream] = useState<StreamState>({
    key,
    live: null,
    status: '连接中',
    price: null,
  })
  const times = reviewTrades
    ?.flatMap((item) => [item.open_time, item.close_time ?? item.open_time])
    .sort()
  const rangeStart = times?.[0]
  const rangeEnd = times?.at(-1)
  const query = useQuery<History>({
    queryKey: trade
      ? [
          'trade-review',
          symbol,
          interval,
          trade.id,
          trade.direction,
          trade.open_time,
          trade.close_time,
          trade.open_price,
          trade.close_price,
          rangeStart,
          rangeEnd,
        ]
      : ['klines', symbol, interval, 1000],
    queryFn: async ({ signal }) =>
      trade
        ? fetchReview(symbol, interval, trade, signal, rangeStart, rangeEnd)
        : { history: await fetchKlines(symbol, interval, signal) },
    enabled,
  })
  const otherReviews = useMemo(
    () =>
      trade && query.data?.baseTimes && reviewTrades
        ? mapOtherReviews(reviewTrades, trade.id, query.data.history, query.data.baseTimes)
        : undefined,
    [trade, query.data, reviewTrades],
  )
  const hasData = Boolean(query.data?.history.length)
  const refetch = query.refetch
  useEffect(() => {
    if (!streaming || !hasData) return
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
          const candle = normalizeKline(row)
          if (!candle) return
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
      current.onclose = async () => {
        if (stopped) return
        if ((await canReconnect()) && !stopped) {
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
  }, [symbol, interval, key, streaming, hasData, refetch])
  const current = trade
    ? { live: null, status: '记录复盘', price: null }
    : stream.key === key
      ? stream
      : { live: null, status: '连接中', price: null }
  return {
    history: query.data?.history ?? [],
    review: query.data?.review,
    otherReviews,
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
