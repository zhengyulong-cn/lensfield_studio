import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import type { UTCTimestamp } from 'lightweight-charts'
import KlineChart from '../lwc-chart'
import type { KlineChartData } from '../lwc-chart'
import { intervals } from './config'
import { contractRef, contractLabel } from './watchlists'
import ReplayControls from './ReplayControls'
import { advanceReplay, startReplay } from './replay'
import type { ReplayState } from './replay'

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
    const open = Number(row.open)
    const high = Number(row.high)
    const low = Number(row.low)
    const close = Number(row.close)
    if (![time, open, high, low, close].every(Number.isFinite)) continue
    byTime.set(time, { time: time as UTCTimestamp, open, high, low, close })
  }
  return [...byTime.entries()].sort(([a], [b]) => a - b).map(([, candle]) => candle)
}

type ReplayMode = 'off' | 'selecting' | 'active'
type Props = {
  symbol: string
  interval: number
  enabledIndicators: string[]
  replayMode: ReplayMode
  onReplayModeChange: (mode: ReplayMode) => void
}

export default function ChartPane({
  symbol,
  interval,
  enabledIndicators,
  replayMode,
  onReplayModeChange,
}: Props) {
  return (
    <ChartPaneContent
      key={`${symbol}-${interval}`}
      symbol={symbol}
      interval={interval}
      enabledIndicators={enabledIndicators}
      replayMode={replayMode}
      onReplayModeChange={onReplayModeChange}
    />
  )
}

function ChartPaneContent({
  symbol,
  interval,
  enabledIndicators,
  replayMode,
  onReplayModeChange,
}: Props) {
  const [live, setLive] = useState<{ candle: KlineChartData; bucketStart: number | null } | null>(
    null,
  )
  const [status, setStatus] = useState('连接中')
  const [price, setPrice] = useState<number | null>(null)
  const [replay, setReplay] = useState<ReplayState | null>(null)
  const query = useQuery({
    queryKey: ['klines', symbol, interval, 200],
    queryFn: ({ signal }) => fetchKlines(symbol, interval, signal),
  })
  const hasData = Boolean(query.data?.length)
  const refetch = query.refetch
  useEffect(() => {
    if (!hasData) return
    let stopped = false
    let socket: WebSocket | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    function connect() {
      if (stopped) return
      const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const currentSocket = new WebSocket(
        `${scheme}//${location.host}/api/v1/futures/stream?${new URLSearchParams({ ...contractRef(symbol), interval_seconds: String(interval) })}`,
      )
      socket = currentSocket
      currentSocket.onopen = () => {
        if (stopped) currentSocket.close()
      }
      currentSocket.onmessage = (event) => {
        if (stopped) return
        const message = JSON.parse(event.data)
        if (message.type === 'tick' || message.type === 'quote') setPrice(message.last_price)
        if (message.type === 'status') {
          if (
            message.status === 'gap' ||
            message.status === 'sync_required' ||
            message.status === 'disconnected' ||
            message.status === 'resync_required'
          ) {
            setLive(null)
            setStatus('行情不连续，请手动同步')
          } else if (message.status === 'waiting_boundary') setStatus('等待行情更新')
        }
        if (message.type === 'kline' || message.type === 'completed') {
          const row = message.data
          const candle = {
            time: Math.floor(Date.parse(row.date_time) / 1000) as UTCTimestamp,
            open: Number(row.open),
            high: Number(row.high),
            low: Number(row.low),
            close: Number(row.close),
          }
          if (message.type === 'kline') {
            const bucketStart =
              typeof row.bucket_start === 'string'
                ? Math.floor(Date.parse(row.bucket_start) / 1000)
                : null
            setLive({
              candle,
              bucketStart:
                bucketStart !== null && Number.isFinite(bucketStart) ? bucketStart : null,
            })
            setStatus('实时更新')
          } else {
            setLive(null)
            void refetch()
          }
        }
      }
      currentSocket.onclose = () => {
        if (!stopped) {
          setStatus('已断开，重连中')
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
  }, [symbol, interval, hasData, refetch])
  const candleMap = new Map((query.data ?? []).map((candle) => [Number(candle.time), candle]))
  if (live) {
    const historicalLatest = Math.max(...candleMap.keys(), -Infinity)
    if (Number(live.candle.time) > historicalLatest) {
      if (live.bucketStart !== null) {
        for (const time of candleMap.keys()) {
          if (time >= live.bucketStart && time <= Number(live.candle.time)) candleMap.delete(time)
        }
      }
      candleMap.set(Number(live.candle.time), live.candle)
    }
  }
  const candles = [...candleMap.entries()].sort(([a], [b]) => a - b).map(([, candle]) => candle)
  const replaySnapshot = replay?.candles
  const replayIndex = replay?.index
  const replayCandles = useMemo(
    () =>
      replaySnapshot && replayIndex !== undefined
        ? replaySnapshot.slice(0, replayIndex + 1)
        : undefined,
    [replaySnapshot, replayIndex],
  )
  const visibleCandles = replayMode === 'active' && replayCandles ? replayCandles : candles
  const replaying = replayMode === 'active' && replay !== null
  useEffect(() => {
    if (!replaying || !replay.playing) return
    const timer = setInterval(() => {
      setReplay((current) => {
        if (!current || !current.playing) return current
        return advanceReplay(current)
      })
    }, 1000 / replay.speed)
    return () => clearInterval(timer)
  }, [replaying, replay?.playing, replay?.speed])

  return (
    <section
      aria-label={`K 线图，${contractLabel(symbol)}，${intervals.find((item) => item.value === interval)?.label}`}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-white w-2xl"
    >
      <div className="z-[1] flex shrink-0 items-center gap-2 px-3 py-2 text-xs">
        <span className="font-semibold text-slate-800">{contractLabel(symbol)}</span>
        <span className="text-slate-500">
          {intervals.find((item) => item.value === interval)?.label}
        </span>
        <span className="text-slate-500">
          {replaying ? '回放中' : status}
          {!replaying && price !== null ? ` · 最新 ${price}` : ''}
        </span>
        {query.data?.length
          ? (() => {
              const candle = visibleCandles[visibleCandles.length - 1]
              return (
                <span className="hidden gap-2 text-slate-500 sm:flex">
                  <span>
                    开 <b className="font-medium text-slate-700">{candle.open}</b>
                  </span>
                  <span>
                    高 <b className="font-medium text-slate-700">{candle.high}</b>
                  </span>
                  <span>
                    低 <b className="font-medium text-slate-700">{candle.low}</b>
                  </span>
                  <span>
                    收{' '}
                    <b
                      className={
                        candle.close >= candle.open
                          ? 'font-medium text-red-600'
                          : 'font-medium text-green-700'
                      }
                    >
                      {candle.close}
                    </b>
                  </span>
                </span>
              )
            })()
          : null}
        {query.isFetching && !query.isPending && <span className="text-slate-400">更新中…</span>}
      </div>
      <div className="min-h-0 flex-1">
        {query.isPending ? (
          <div
            role="status"
            className="flex h-full items-center justify-center text-sm text-slate-500"
          >
            正在加载行情…
          </div>
        ) : query.isError && !query.data ? (
          <div
            role="alert"
            className="flex h-full flex-col items-center justify-center gap-2 text-sm text-slate-500"
          >
            <span>行情加载失败</span>
            <button
              type="button"
              onClick={() => query.refetch()}
              className="text-teal-700 underline underline-offset-4"
            >
              重试
            </button>
          </div>
        ) : query.data?.length ? (
          <KlineChart
            key={`${symbol}-${interval}`}
            data={visibleCandles}
            enabledIndicators={enabledIndicators}
            selectingReplay={replayMode === 'selecting'}
            replayActive={replaying}
            onReplayCancel={() => onReplayModeChange('off')}
            onReplaySelect={(index) => {
              setReplay(startReplay(candles, index))
              onReplayModeChange('active')
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            暂无 K 线数据
          </div>
        )}
      </div>
      {replaying && (
        <ReplayControls
          playing={replay.playing}
          speed={replay.speed}
          current={replay.index + 1}
          total={replay.candles.length}
          onToggle={() =>
            setReplay((current) => current && { ...current, playing: !current.playing })
          }
          onNext={() => setReplay((current) => current && advanceReplay(current, true))}
          onSpeedChange={(speed) => setReplay((current) => current && { ...current, speed })}
          onClose={() => {
            setReplay(null)
            onReplayModeChange('off')
          }}
        />
      )}
      {query.isError && query.data && (
        <div role="alert" className="px-3 py-1 text-xs text-amber-700">
          刷新失败，显示上次获取的数据。
        </div>
      )}
    </section>
  )
}
