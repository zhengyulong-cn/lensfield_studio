import { Button, Checkbox, Select, Switch, Tooltip } from '@radix-ui/themes'
import { IconAction, interactive } from '../controls'
import {
  CheckCircledIcon,
  CrossCircledIcon,
  Cross2Icon,
  ReloadIcon,
  QuestionMarkCircledIcon,
  TargetIcon,
} from '@radix-ui/react-icons'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { mergeCandles } from '../market'
import { contractLabel } from '../watchlists'
import type { Contract, KlineChartData, LiveCandle, OpportunityFeed, Watchlist } from '../types'
import { calculateSegments } from '../chart/indicators/segment/segment'
import { formatStructureLabel } from '../chart/indicators/segment/structure'
import { calculateDevelopingStructure } from '../chart/indicators/segment/developing-structure'
import { calculateMacd } from '../chart/indicators/macd'
import { calculateAdx, calculateAdxState } from '../chart/indicators/adx'
import { calculateEma } from '../chart/indicators/ema'
import { calculateCandleSignalFlags } from '../chart/indicators/candle-signals'
import { classifyVolume } from '../chart/indicators/volume'
import { formatCandleTime, selectCandleHistory } from './candle-history'
import {
  concludeOpportunity,
  matchesOpportunityFilter,
  operationDirection,
} from './opportunity-conclusion'
import type { ConclusionAnalysis, MacdState } from './opportunity-conclusion'

type PeriodData = {
  history: KlineChartData[]
  closedHistory: KlineChartData[]
  live: LiveCandle | null
  error: string
  loaded: boolean
  status: string
}
const initial: PeriodData = {
  history: [],
  closedHistory: [],
  live: null,
  error: '',
  loaded: false,
  status: '连接中',
}

function FilterHelp({ label, content }: { label: string; content: ReactNode }) {
  return (
    <Tooltip content={content} delayDuration={350} side="bottom" className="max-w-80!">
      <button
        type="button"
        aria-label={label}
        className="inline-flex size-5 cursor-help items-center justify-center rounded text-slate-400 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-teal-600"
      >
        <QuestionMarkCircledIcon width={14} height={14} />
      </button>
    </Tooltip>
  )
}

function OpportunityConditions({ opening = false }: { opening?: boolean }) {
  return (
    <div className="space-y-2 leading-5">
      <div>
        <p className="font-semibold">{opening ? '开多机会' : '多头机会'}</p>
        <p>30F 操作方向为「寻找做多机会」。</p>
        <p>
          30F 已收盘「包含 / 影线」最近 3 条中，最新一条为阳包阴或滞跌，且至少 1
          条阳包阴或滞跌放量，天量也计入。
        </p>
        {opening && <p>5F 最新结构为多头结构或空头受阻。</p>}
        {opening && <p>5F 最近一条「包含 / 影线」为阳包阴或滞跌。</p>}
      </div>
      <div>
        <p className="font-semibold">{opening ? '开空机会' : '空头机会'}</p>
        <p>30F 操作方向为「寻找做空机会」。</p>
        <p>
          30F 已收盘「包含 / 影线」最近 3 条中，最新一条为阴包阳或滞涨，且至少 1
          条阴包阳或滞涨放量，天量也计入。
        </p>
        {opening && <p>5F 最新结构为空头结构或多头受阻。</p>}
        {opening && <p>5F 最近一条「包含 / 影线」为阴包阳或滞涨。</p>}
      </div>
      {opening ? (
        <p>同时勾选「预备池」时，也只显示开多和开空机会。</p>
      ) : (
        <p>
          多空机会包含开多和开空机会。操作方向依次依据受阻结构、多空结构及 EMA20 与 EMA120 的比较。
        </p>
      )}
    </div>
  )
}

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
          ...(update.closedHistory ? { closedHistory: update.closedHistory } : {}),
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
  isThirtyMinute = false,
  auto = false,
): {
  structure: string
  structureKind?: 1 | -1
  developing: string
  macd: string
  adx?: string
  candleStatus?: string
  conclusion: ConclusionAnalysis
} {
  if (!data.loaded)
    return {
      structure: '加载中…',
      developing: '加载中…',
      macd: '加载中…',
      adx: '加载中…',
      candleStatus: '加载中…',
      conclusion: { status: 'loading', structure: null, macd: '数据不足' },
    }
  if (data.error)
    return {
      structure: data.error,
      developing: '—',
      macd: '—',
      adx: '行情异常',
      candleStatus: '行情异常',
      conclusion: { status: 'error', structure: null, macd: '数据不足' },
    }
  const bars = data.history.length ? mergeCandles(data.history, data.live) : []
  if (!bars.length)
    return {
      structure: '暂无 K 线',
      developing: '—',
      macd: '—',
      adx: '数据不足',
      candleStatus: '暂无 K 线',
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
  const candleBars = isThirtyMinute ? data.closedHistory : bars
  const flags = calculateCandleSignalFlags(candleBars)
  const volumes = classifyVolume(
    candleBars.map(({ volume, ...bar }) => ({
      ...bar,
      customValues: volume === undefined ? bar.customValues : { ...bar.customValues, volume },
    })),
  )
  const adxState = isThirtyMinute ? calculateAdxState(calculateAdx(bars)) : null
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
    adx: adxState,
    recentCandles: selectCandleHistory(candleBars, flags, volumes),
    ...(isThirtyMinute && {
      ema20: calculateEma(bars, 20).at(-1)?.value,
      ema120: calculateEma(bars, 120).at(-1)?.value,
    }),
  }
  const adx = isThirtyMinute
    ? conclusion.status === 'error'
      ? '行情异常'
      : (adxState ?? '状态待确认')
    : undefined
  return {
    structure,
    structureKind,
    developing: state,
    macd,
    adx,
    conclusion,
  }
}

function CandleHistory({ analysis }: { analysis: ReturnType<typeof analyze> }) {
  if (analysis.candleStatus) return <span>{analysis.candleStatus}</span>
  const items = analysis.conclusion.recentCandles ?? []
  const volumeLabels = {
    high: '放量',
    extreme: '天量',
    normal: '未放量',
    unavailable: '成交量数据不足',
  }
  return (
    <div className="max-h-36 space-y-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
      {!items.length && <p>暂无形态</p>}
      {items.map((item, index) => (
        <div key={index} className="flex flex-wrap items-center gap-x-1.5">
          <span aria-label="K线形态">{item.markers.join(' ')}</span>
          <time className="whitespace-nowrap tabular-nums">{formatCandleTime(item.time)}</time>
          <span title={volumeLabels[item.volume]} aria-label={volumeLabels[item.volume]} role="img">
            {item.volume === 'unavailable' ? (
              <span className="text-slate-500">—</span>
            ) : item.volume === 'normal' ? (
              <CrossCircledIcon className="text-red-600" />
            ) : (
              <CheckCircledIcon className="text-green-600" />
            )}
          </span>
        </div>
      ))}
    </div>
  )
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
  adxFilter,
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
  adxFilter: boolean
}) {
  const five = usePeriod(symbol, 300, feed, auto, revision)
  const thirty = usePeriod(symbol, 1800, feed, auto, revision)
  const a = useMemo(() => analyze(five, false, auto), [five, auto])
  const b = useMemo(() => analyze(thirty, true, auto), [thirty, auto])
  const operation = operationDirection(b.conclusion)
  const conclusion = concludeOpportunity(b.conclusion, a.conclusion)
  const visible = matchesOpportunityFilter(
    conclusion.direction,
    conclusion.opening,
    opportunitiesOnly,
    openingsOnly,
    adxFilter,
    b.conclusion.adx,
  )
  return (
    <tr
      hidden={!visible}
      className={`group ${current ? 'bg-teal-50/50' : 'bg-white hover:bg-slate-50/80'}`}
    >
      <th
        scope="row"
        className={`sticky left-0 z-10 border-b border-r border-slate-200/80 p-0 text-left align-middle shadow-[3px_0_8px_-6px_rgba(15,23,42,0.22)] ${current ? 'bg-teal-50' : 'bg-white group-hover:bg-slate-50'}`}
      >
        <button
          type="button"
          onClick={() => onSelect(symbol)}
          aria-current={current ? 'true' : undefined}
          className={`relative flex min-h-14 w-full cursor-pointer items-center gap-1 px-3 py-2 text-left focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-500 ${current ? 'text-teal-800' : 'text-slate-800 hover:text-teal-700'}`}
        >
          {current && (
            <span
              aria-hidden="true"
              className="absolute inset-y-2 left-0 w-0.5 rounded-r bg-teal-500"
            />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold" title={name}>
              {name}
            </span>
            <span className="mt-1 block truncate font-mono text-[11px] font-normal tracking-wide text-slate-500">
              {contractLabel(symbol)}
            </span>
            {auto && (
              <span
                className="mt-1 block truncate text-[10px] font-normal text-slate-500"
                title={five.status}
              >
                {five.status}
              </span>
            )}
          </span>
          {current && (
            <span className="shrink-0 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-medium text-teal-800 max-sm:hidden">
              当前
            </span>
          )}
        </button>
      </th>
      {[
        {
          text:
            operation === 'bullish'
              ? '寻找做多机会'
              : operation === 'bearish'
                ? '寻找做空机会'
                : b.conclusion.status === 'loading'
                  ? '加载中…'
                  : b.conclusion.status === 'error'
                    ? '行情异常'
                    : b.conclusion.status === 'conflict'
                      ? '信号冲突'
                      : '数据不足',
          kind: operation === 'bullish' ? -1 : operation === 'bearish' ? 1 : undefined,
        },
        { text: b.developing },
        { text: b.structure, kind: b.structureKind },
        { text: b.adx ?? '—' },
        { text: b.macd },
        { text: <CandleHistory analysis={b} /> },
        { text: a.developing },
        { text: a.structure, kind: a.structureKind },
        { text: a.macd },
        { text: <CandleHistory analysis={a} /> },
      ].map(({ text, kind }, index) => (
        <td
          key={index}
          className={`border-b border-slate-100 px-4 py-3 align-middle text-xs leading-5 wrap-break-word ${index === 6 ? 'border-l border-l-slate-200/80' : ''} ${kind === -1 ? 'font-medium text-red-600' : kind === 1 ? 'font-medium text-green-700' : 'text-slate-600'}`}
        >
          {text}
        </td>
      ))}
      <td
        className={`sticky right-0 z-10 border-b border-l border-slate-200 px-4 py-3 align-middle text-xs font-medium shadow-[-3px_0_8px_-6px_rgba(15,23,42,0.22)] ${current ? 'bg-teal-50' : 'bg-white group-hover:bg-slate-50'} text-slate-500`}
      >
        <span
          className={
            conclusion.direction === 'bullish'
              ? 'inline-block rounded bg-red-50 px-2 py-1 font-semibold text-red-700'
              : conclusion.direction === 'bearish'
                ? 'inline-block rounded bg-green-50 px-2 py-1 font-semibold text-green-800'
                : undefined
          }
        >
          {conclusion.label}
        </span>
        {conclusion.detail && (
          <span className="mt-1 block font-normal text-slate-500">{conclusion.detail}</span>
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
  const [adxFilter, setAdxFilter] = useState(false)
  const list = lists.find((item) => item.id === activeListId)
  return (
    <aside
      aria-label="机会扫描"
      className="absolute inset-y-0 right-11 z-10 flex w-[min(58rem,calc(100%-2.75rem))] flex-col border-l border-slate-200 bg-white shadow-lg shadow-slate-900/5 md:static md:shadow-none md:w-[min(58rem,65%)] md:shrink-0"
    >
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2.5">
        <h2 className="mr-auto flex items-center gap-2 text-sm font-semibold text-slate-900">
          <TargetIcon className="text-teal-700" />
          机会扫描
        </h2>
        <IconAction label="关闭机会扫描" onClick={onClose}>
          <Cross2Icon />
        </IconAction>
        <div className="flex w-full flex-wrap items-center gap-3">
          <Select.Root
            value={activeListId === undefined ? undefined : String(activeListId)}
            onValueChange={(value) => {
              onListSelect(Number(value))
              setStarted(auto)
            }}
            disabled={!lists.length}
          >
            <Select.Trigger
              className="max-w-44! cursor-pointer!"
              aria-label="选择扫描的自选列表"
              placeholder="暂无自选列表"
            />
            <Select.Content color="teal">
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
            className={interactive}
            color="teal"
            variant="solid"
            disabled={!list?.symbols.length}
            onClick={() => {
              setStarted(true)
              setRevision((value) => value + 1)
            }}
          >
            <ReloadIcon />
            刷新扫描
          </Button>
          <div className="flex items-center gap-1.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <Checkbox
                color="teal"
                checked={opportunitiesOnly}
                onCheckedChange={(checked) => setOpportunitiesOnly(checked === true)}
              />
              预备池
            </label>
            <FilterHelp label="预备池筛选条件" content={<OpportunityConditions />} />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <Checkbox
                color="teal"
                checked={openingsOnly}
                onCheckedChange={(checked) => setOpeningsOnly(checked === true)}
              />
              操作池
            </label>
            <FilterHelp label="操作池筛选条件" content={<OpportunityConditions opening />} />
          </div>
          <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <Checkbox
                color="teal"
                checked={adxFilter}
                onCheckedChange={(checked) => setAdxFilter(checked === true)}
              />
              30F ADX过滤
            </label>
            <FilterHelp
              label="30F ADX筛选条件"
              content="仅显示 30F ADX 状态为低位发散、高位发散或超低位沉寂的合约。"
            />
          </div>
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <Switch
              color="teal"
              size="1"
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
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-width:thin]">
        <table className="w-full min-w-300 table-fixed border-separate border-spacing-0 text-left text-sm">
          <colgroup>
            <col className="w-36 max-sm:w-24" />
            <col className="w-36" />
            <col className="w-40" />
            <col className="w-48" />
            <col className="w-28" />
            <col className="w-28" />
            <col className="w-60" />
            <col className="w-40" />
            <col className="w-48" />
            <col className="w-28" />
            <col className="w-60" />
            <col className="w-32 max-sm:w-24" />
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
                colSpan={6}
                scope="colgroup"
                className="border-b border-slate-200 px-4 py-2 text-xs font-semibold text-slate-800"
              >
                30 分钟
              </th>
              <th
                colSpan={4}
                scope="colgroup"
                className="border-b border-l border-slate-200 px-4 py-2 text-xs font-semibold text-slate-800"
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
                '操作方向',
                '构筑段',
                '最新结构',
                'ADX 状态',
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
                  className={`border-b border-slate-200 px-4 py-2 font-normal whitespace-nowrap ${index === 6 ? 'border-l border-l-slate-200' : ''}`}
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
                  adxFilter={adxFilter}
                />
              ))}
          </tbody>
        </table>
        {(!list?.symbols.length || !started) && (
          <p className="sticky left-0 px-4 py-10 text-center text-sm text-slate-500">
            {!list?.symbols.length ? '当前列表暂无合约' : '点击刷新扫描或开启自动扫描'}
          </p>
        )}
      </div>
    </aside>
  )
}
