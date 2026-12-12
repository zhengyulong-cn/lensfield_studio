import { Button, Select, Switch } from '@radix-ui/themes'
import { useEffect, useMemo, useState } from 'react'
import { mergeCandles } from '../market'
import { contractLabel } from '../watchlists'
import type { Contract, KlineChartData, LiveCandle, OpportunityFeed, Watchlist } from '../types'
import { calculateSegments } from '../chart/indicators/segment/segment'
import { formatStructureLabel } from '../chart/indicators/segment/structure'
import { calculateDevelopingStructure } from '../chart/indicators/segment/developing-structure'
import { calculateMacd } from '../chart/indicators/macd'
import { calculateCandleSignalFlags } from '../chart/indicators/candle-signals'

type PeriodData = {
  history: KlineChartData[]
  live: LiveCandle | null
  error: string
  loaded: boolean
  status: string
}
const initial: PeriodData = { history: [], live: null, error: '', loaded: false, status: '连接中' }

function usePeriod(
  symbol: string,
  interval: number,
  feed: OpportunityFeed,
  auto: boolean,
  revision: number,
) {
  const [data, setData] = useState<PeriodData>(initial)
  useEffect(() => {
    let stopped = false
    let stop: (() => void) | undefined
    let snapshotTimer: ReturnType<typeof setTimeout> | undefined
    let flushTimer: ReturnType<typeof setTimeout> | undefined
    let pendingLive: LiveCandle | null | undefined
    setData(initial)
    stop = feed(symbol, interval, (update) => {
      if (stopped) return
      if (update.status) setData((old) => ({ ...old, status: update.status ?? old.status }))
      if (update.history || update.error) {
        setData((old) => ({
          ...old,
          ...(update.history ? { history: update.history } : {}),
          error: update.error ?? '',
          loaded: true,
        }))
        if (!auto && !snapshotTimer) snapshotTimer = setTimeout(() => stop?.(), 1200)
      }
      if (update.live !== undefined) {
        pendingLive = update.live
        if (!flushTimer)
          flushTimer = setTimeout(() => {
            flushTimer = undefined
            if (!stopped && pendingLive !== undefined)
              setData((old) => ({ ...old, live: pendingLive ?? null }))
          }, 500)
      }
    })
    return () => {
      stopped = true
      stop?.()
      if (snapshotTimer) clearTimeout(snapshotTimer)
      if (flushTimer) clearTimeout(flushTimer)
    }
  }, [symbol, interval, feed, auto, revision])
  return data
}

function analyze(data: PeriodData) {
  if (!data.loaded)
    return { structure: '加载中…', developing: '加载中…', macd: '加载中…', candle: '加载中…' }
  if (data.error) return { structure: data.error, developing: '—', macd: '—', candle: '—' }
  const bars = data.history.length ? mergeCandles(data.history, data.live) : []
  if (!bars.length) return { structure: '暂无 K 线', developing: '—', macd: '—', candle: '—' }
  const pivots = calculateSegments(bars)
  const developing = calculateDevelopingStructure(bars, pivots)
  const state =
    developing.type === 'unavailable'
      ? '暂无构筑段'
      : developing.type === 'conflict'
        ? '信号冲突'
        : `构筑${developing.direction === 'up' ? '上涨' : '下跌'}段${developing.type === 'signal' ? '潜在反转' : '延续'}`
  const structure =
    developing.type === 'unavailable' || developing.type === 'conflict'
      ? '—'
      : developing.structure
        ? formatStructureLabel(developing.structure)
        : developing.insufficientData
          ? '历史数据不足'
          : '没有结构'
  const structureKind =
    developing.type === 'continuing' || developing.type === 'signal'
      ? developing.structure?.kind
      : undefined
  const histogram = calculateMacd(bars)
    .histogram.slice(-3)
    .map((item) => item.value)
  let macd = '数据不足'
  if (bars.length >= 20 && histogram.length === 3) {
    const [a, b, c] = histogram
    macd =
      c > 0 && a < b && b < c
        ? '红柱增强'
        : c > 0 && a > b && b > c
          ? '红柱减弱'
          : c < 0 && a > b && b > c
            ? '绿柱增强'
            : c < 0 && a < b && b < c
              ? '绿柱减弱'
              : '无连续变化'
  }
  const flags = calculateCandleSignalFlags(bars)
  let candle = '暂无'
  for (let i = flags.length - 1; i >= 0; i--) {
    const f = flags[i]
    const markers = [
      f.bullishEngulfing && '⏫',
      f.bearishEngulfing && '⏬',
      f.longLowerShadow && '👆',
      f.longUpperShadow && '👇',
    ].filter(Boolean)
    if (markers.length) {
      candle = `${markers.join(' ')} · ${flags.length - 1 - i} 根前`
      break
    }
  }
  return { structure, structureKind, developing: state, macd, candle }
}

function Row({
  symbol,
  name,
  current,
  onSelect,
  feed,
  auto,
  revision,
}: {
  symbol: string
  name: string
  current: boolean
  onSelect: (symbol: string) => void
  feed: OpportunityFeed
  auto: boolean
  revision: number
}) {
  const five = usePeriod(symbol, 300, feed, auto, revision)
  const thirty = usePeriod(symbol, 1800, feed, auto, revision)
  const a = useMemo(() => analyze(five), [five])
  const b = useMemo(() => analyze(thirty), [thirty])
  return (
    <tr className={current ? 'bg-indigo-50/70' : 'hover:bg-slate-50'}>
      <th
        scope="row"
        className="sticky left-0 z-10 border-b border-slate-100 bg-white px-3 py-3 text-left align-top"
      >
        <button
          type="button"
          onClick={() => onSelect(symbol)}
          aria-current={current ? 'true' : undefined}
          className="text-left font-medium text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          <span className="block">{name}</span>
          <span className="block text-xs font-normal text-slate-400">{contractLabel(symbol)}</span>
        </button>
        {auto && (
          <span className="mt-1 block text-[10px] font-normal text-slate-400">{five.status}</span>
        )}
      </th>
      {[
        { text: b.developing },
        { text: b.structure, kind: b.structureKind },
        { text: b.macd },
        { text: b.candle },
        { text: a.developing },
        { text: a.structure, kind: a.structureKind },
        { text: a.macd },
        { text: a.candle },
      ].map(({ text, kind }, index) => (
        <td
          key={index}
          className={`border-b border-slate-100 px-3 py-3 align-top text-xs leading-5 ${kind === -1 ? 'text-red-600' : kind === 1 ? 'text-green-700' : 'text-slate-600'}`}
        >
          {text}
        </td>
      ))}
    </tr>
  )
}

export default function OpportunityPanel({
  lists,
  activeListId,
  onListSelect,
  contracts,
  symbol,
  onSelect,
  feed,
  onClose,
}: {
  lists: Watchlist[]
  activeListId?: number
  onListSelect: (id: number) => void
  contracts: Contract[]
  symbol: string
  onSelect: (symbol: string) => void
  feed: OpportunityFeed
  onClose: () => void
}) {
  const [auto, setAuto] = useState(false)
  const [revision, setRevision] = useState(0)
  const [started, setStarted] = useState(false)
  const list = lists.find((item) => item.id === activeListId)
  return (
    <aside
      aria-label="机会扫描"
      className="absolute inset-y-0 right-11 z-10 flex w-[min(58rem,calc(100%-2.75rem))] flex-col border-l border-slate-200 bg-white shadow-lg md:static md:w-[min(58rem,65%)] md:shrink-0"
    >
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
        <div className="mr-auto">
          <h2 className="text-sm font-semibold text-slate-900">机会扫描</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭机会扫描"
          className="rounded px-2 text-xl text-slate-400 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          ×
        </button>
        <div className="flex w-full flex-wrap items-center gap-3">
          <Select.Root
            value={activeListId === undefined ? undefined : String(activeListId)}
            onValueChange={(value) => {
              onListSelect(Number(value))
              setStarted(auto)
            }}
            disabled={!lists.length}
          >
            <Select.Trigger aria-label="选择扫描的自选列表" placeholder="暂无自选列表" />
            <Select.Content>
              {lists.map((item) => (
                <Select.Item value={String(item.id)} key={item.id}>
                  {item.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <Button
            type="button"
            size="2"
            variant="soft"
            disabled={!list?.symbols.length}
            onClick={() => {
              setStarted(true)
              setRevision((value) => value + 1)
            }}
          >
            刷新扫描
          </Button>
          <label className="ml-auto flex items-center gap-2 text-xs text-slate-600">
            <Switch
              checked={auto}
              onCheckedChange={(checked) => {
                setAuto(checked)
                if (checked) setStarted(true)
              }}
            />
            自动扫描
          </label>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[1240px] table-fixed text-left text-sm">
          <thead className="sticky top-0 z-20 bg-slate-50 text-xs text-slate-500">
            <tr>
              {[
                '合约',
                '30F 构筑段',
                '30F 最新结构',
                '30F MACD',
                '30F 包含 / 影线',
                '5F 构筑段',
                '5F 最新结构',
                '5F MACD',
                '5F 包含 / 影线',
              ].map((title) => (
                <th key={title} className="border-b border-slate-200 px-3 py-2 font-medium">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {started &&
              list?.symbols.map((code) => (
                <Row
                  key={code}
                  symbol={code}
                  name={contracts.find((item) => item.symbol === code)?.name ?? contractLabel(code)}
                  current={code === symbol}
                  onSelect={onSelect}
                  feed={feed}
                  auto={auto}
                  revision={revision}
                />
              ))}
          </tbody>
        </table>
        {(!list?.symbols.length || !started) && (
          <p className="px-4 py-10 text-center text-sm text-slate-400">
            {!list?.symbols.length ? '当前列表暂无合约' : '点击刷新扫描或开启自动扫描'}
          </p>
        )}
      </div>
    </aside>
  )
}
