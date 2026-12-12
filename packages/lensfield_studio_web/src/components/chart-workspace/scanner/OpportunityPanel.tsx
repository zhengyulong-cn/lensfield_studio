import { Button, Checkbox, Select, Switch } from '@radix-ui/themes'
import { CheckCircledIcon, CrossCircledIcon } from '@radix-ui/react-icons'
import { useEffect, useMemo, useState } from 'react'
import { mergeCandles } from '../market'
import { contractLabel } from '../watchlists'
import type { Contract, KlineChartData, LiveCandle, OpportunityFeed, Watchlist } from '../types'
import { calculateSegments } from '../chart/indicators/segment/segment'
import { formatStructureLabel } from '../chart/indicators/segment/structure'
import { calculateDevelopingStructure } from '../chart/indicators/segment/developing-structure'
import { calculateMacd } from '../chart/indicators/macd'
import { calculateCandleSignalFlags } from '../chart/indicators/candle-signals'
import { classifyVolume } from '../chart/indicators/volume'
import type { VolumeLevel } from '../chart/indicators/volume'
import {
  concludeOpportunity,
  matchesFiveMinuteStructure,
  matchesOpportunityFilter,
} from './opportunity-conclusion'
import type { ConclusionAnalysis, MacdState } from './opportunity-conclusion'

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

function analyze(
  data: PeriodData,
  includeVolume = false,
  auto = false,
): {
  structure: string
  structureKind?: 1 | -1
  developing: string
  macd: string
  candle: string
  candleVolume?: VolumeLevel
  conclusion: ConclusionAnalysis
} {
  if (!data.loaded)
    return {
      structure: '加载中…',
      developing: '加载中…',
      macd: '加载中…',
      candle: '加载中…',
      conclusion: { status: 'loading', structure: null, macd: '数据不足' },
    }
  if (data.error)
    return {
      structure: data.error,
      developing: '—',
      macd: '—',
      candle: '—',
      conclusion: { status: 'error', structure: null, macd: '数据不足' },
    }
  const bars = data.history.length ? mergeCandles(data.history, data.live) : []
  if (!bars.length)
    return {
      structure: '暂无 K 线',
      developing: '—',
      macd: '—',
      candle: '—',
      conclusion: { status: 'empty', structure: null, macd: '数据不足' },
    }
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
  let macd: MacdState = '数据不足'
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
  let signalIndex: number | undefined
  for (let i = flags.length - 1; i >= 0; i--) {
    const f = flags[i]
    const markers = [
      f.rawBullishEngulfing && '⏫',
      f.rawBearishEngulfing && '⏬',
      f.longLowerShadow && '👆',
      f.longUpperShadow && '👇',
    ].filter(Boolean)
    if (markers.length) {
      candle = `${markers.join(' ')} · ${flags.length - 1 - i} 根前`
      signalIndex = i
      break
    }
  }
  const candleVolume =
    includeVolume && signalIndex !== undefined
      ? classifyVolume(
          bars.map(({ volume, ...bar }) => ({
            ...bar,
            customValues: volume === undefined ? bar.customValues : { ...bar.customValues, volume },
          })),
        )[signalIndex]
      : undefined
  const conclusion: ConclusionAnalysis = {
    status:
      auto && ['行情不连续', '未开启采集或未同步', '连接断开，重连中'].includes(data.status)
        ? 'error'
        : developing.type === 'conflict'
          ? 'conflict'
          : (developing.type === 'signal' || developing.type === 'continuing') &&
              developing.insufficientData
            ? 'insufficient'
            : 'ready',
    structure:
      developing.type === 'signal' || developing.type === 'continuing'
        ? developing.structure
        : null,
    macd,
    latestCandle: flags.at(-1),
  }
  return { structure, structureKind, developing: state, macd, candle, candleVolume, conclusion }
}

function Row({
  symbol,
  name,
  current,
  onSelect,
  feed,
  auto,
  revision,
  opportunitiesOnly,
  openingsOnly,
}: {
  symbol: string
  name: string
  current: boolean
  onSelect: (symbol: string) => void
  feed: OpportunityFeed
  auto: boolean
  revision: number
  opportunitiesOnly: boolean
  openingsOnly: boolean
}) {
  const five = usePeriod(symbol, 300, feed, auto, revision)
  const thirty = usePeriod(symbol, 1800, feed, auto, revision)
  const a = useMemo(() => analyze(five, false, auto), [five, auto])
  const b = useMemo(() => analyze(thirty, true, auto), [thirty, auto])
  const conclusion = concludeOpportunity(b.conclusion, a.conclusion)
  const opening =
    conclusion.direction !== null && matchesFiveMinuteStructure(a.conclusion, conclusion.direction)
  const visible = matchesOpportunityFilter(
    conclusion.direction,
    opening,
    opportunitiesOnly,
    openingsOnly,
  )
  return (
    <tr
      hidden={!visible}
      className={`group ${current ? 'bg-indigo-50/50' : 'bg-white hover:bg-slate-50/80'}`}
    >
      <th
        scope="row"
        className={`sticky left-0 z-10 border-b border-r border-slate-200/80 p-0 text-left align-middle shadow-[3px_0_8px_-6px_rgba(15,23,42,0.22)] ${current ? 'bg-indigo-50' : 'bg-white group-hover:bg-slate-50'}`}
      >
        <button
          type="button"
          onClick={() => onSelect(symbol)}
          aria-current={current ? 'true' : undefined}
          className={`relative flex min-h-16 w-full items-center gap-2 px-4 py-2.5 text-left focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-500 ${current ? 'text-indigo-800' : 'text-slate-800 hover:text-indigo-700'}`}
        >
          {current && (
            <span
              aria-hidden="true"
              className="absolute inset-y-2 left-0 w-0.5 rounded-r bg-indigo-500"
            />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold" title={name}>
              {name}
            </span>
            <span className="mt-1 block truncate font-mono text-[11px] font-normal tracking-wide text-slate-400">
              {contractLabel(symbol)}
            </span>
            {auto && (
              <span
                className="mt-1 block truncate text-[10px] font-normal text-slate-400"
                title={five.status}
              >
                {five.status}
              </span>
            )}
          </span>
          {current && (
            <span className="shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600">
              当前
            </span>
          )}
        </button>
      </th>
      {[
        { text: b.developing },
        { text: b.structure, kind: b.structureKind },
        { text: b.macd },
        { text: b.candle, volume: b.candleVolume },
        { text: a.developing },
        { text: a.structure, kind: a.structureKind },
        { text: a.macd },
        { text: a.candle },
      ].map(({ text, kind, volume }, index) => (
        <td
          key={index}
          className={`border-b border-slate-100 px-4 py-3 align-middle text-xs leading-5 wrap-break-word ${index === 4 ? 'border-l border-l-slate-200/80' : ''} ${kind === -1 ? 'font-medium text-red-600' : kind === 1 ? 'font-medium text-green-700' : 'text-slate-600'}`}
        >
          {text}
          {volume !== undefined &&
            (volume === 'unavailable' ? (
              <span
                className="ml-1.5 text-slate-400"
                title="成交量数据不足"
                aria-label="成交量数据不足"
              >
                —
              </span>
            ) : volume === 'high' || volume === 'extreme' ? (
              <CheckCircledIcon
                className="ml-1.5 inline-block align-[-2px] text-green-600"
                aria-label={volume === 'high' ? '放量' : '天量'}
                role="img"
              />
            ) : (
              <CrossCircledIcon
                className="ml-1.5 inline-block align-[-2px] text-red-600"
                aria-label="未放量"
                role="img"
              />
            ))}
        </td>
      ))}
      <td
        className={`sticky right-0 z-10 border-b border-l border-slate-200 px-4 py-3 align-middle text-xs font-medium shadow-[-3px_0_8px_-6px_rgba(15,23,42,0.22)] ${current ? 'bg-indigo-50' : 'bg-white group-hover:bg-slate-50'} ${conclusion.direction === 'bullish' ? 'text-red-600' : conclusion.direction === 'bearish' ? 'text-green-700' : 'text-slate-500'}`}
      >
        {conclusion.label}
        {conclusion.detail && (
          <span className="mt-1 block font-normal text-slate-400">{conclusion.detail}</span>
        )}
      </td>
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
  const [opportunitiesOnly, setOpportunitiesOnly] = useState(false)
  const [openingsOnly, setOpeningsOnly] = useState(false)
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
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <Checkbox
              checked={opportunitiesOnly}
              onCheckedChange={(checked) => setOpportunitiesOnly(checked === true)}
            />
            只看多空机会
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <Checkbox
              checked={openingsOnly}
              onCheckedChange={(checked) => setOpeningsOnly(checked === true)}
            />
            只看开仓机会
          </label>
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
        <table className="w-full min-w-325 table-fixed border-separate border-spacing-0 text-left text-sm">
          <colgroup>
            <col className="w-36" />
            <col className="w-40" />
            <col className="w-48" />
            <col className="w-28" />
            <col className="w-36" />
            <col className="w-40" />
            <col className="w-48" />
            <col className="w-28" />
            <col className="w-36" />
            <col className="w-36" />
          </colgroup>
          <thead className="sticky top-0 z-20 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th
                rowSpan={2}
                scope="col"
                className="sticky left-0 z-30 border-r border-b border-slate-200 bg-slate-50 px-4 align-middle font-medium shadow-[3px_0_8px_-6px_rgba(15,23,42,0.22)]"
              >
                合约
              </th>
              <th
                colSpan={4}
                scope="colgroup"
                className="border-b border-slate-200 px-4 pt-3 pb-2 text-[11px] font-semibold tracking-wide text-slate-700"
              >
                30 分钟
              </th>
              <th
                colSpan={4}
                scope="colgroup"
                className="border-b border-l border-slate-200 px-4 pt-3 pb-2 text-[11px] font-semibold tracking-wide text-slate-700"
              >
                5 分钟
              </th>
              <th
                rowSpan={2}
                scope="col"
                className="sticky right-0 z-30 border-b border-l border-slate-200 bg-slate-50 px-4 align-middle text-xs font-medium text-slate-700 shadow-[-3px_0_8px_-6px_rgba(15,23,42,0.22)]"
              >
                结论
              </th>
            </tr>
            <tr>
              {[
                '构筑段',
                '最新结构',
                'MACD',
                '包含 / 影线',
                '构筑段',
                '最新结构',
                'MACD',
                '包含 / 影线',
              ].map((title, index) => (
                <th
                  key={`${index}-${title}`}
                  scope="col"
                  className={`border-b border-slate-200 px-4 py-2 font-normal whitespace-nowrap ${index === 4 ? 'border-l border-l-slate-200' : ''}`}
                >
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
                  opportunitiesOnly={opportunitiesOnly}
                  openingsOnly={openingsOnly}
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
