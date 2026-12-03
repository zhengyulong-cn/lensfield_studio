import { useQuery } from '@tanstack/react-query'
import type { UTCTimestamp } from 'lightweight-charts'
import KlineChart from '../lwc-chart'
import type { KlineChartData } from '../lwc-chart'
import { intervals } from './config'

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
    symbol,
    interval_seconds: String(interval),
    data_length: '200',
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

type Props = { symbol: string; interval: number }

export default function ChartPane({ symbol, interval }: Props) {
  const query = useQuery({
    queryKey: ['klines', symbol, interval, 200],
    queryFn: ({ signal }) => fetchKlines(symbol, interval, signal),
  })
  return (
    <section
      aria-label={`K 线图，${symbol}，${intervals.find((item) => item.value === interval)?.label}`}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-white w-2xl"
    >
      <div className="z-[1] flex shrink-0 items-center gap-2 px-3 py-2 text-xs">
        <span className="font-semibold text-slate-800">{symbol}</span>
        <span className="text-slate-500">
          {intervals.find((item) => item.value === interval)?.label}
        </span>
        {query.data?.length
          ? (() => {
              const candle = query.data[query.data.length - 1]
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
          <KlineChart data={query.data} />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            暂无 K 线数据
          </div>
        )}
      </div>
      {query.isError && query.data && (
        <div role="alert" className="px-3 py-1 text-xs text-amber-700">
          刷新失败，显示上次获取的数据。
        </div>
      )}
    </section>
  )
}
