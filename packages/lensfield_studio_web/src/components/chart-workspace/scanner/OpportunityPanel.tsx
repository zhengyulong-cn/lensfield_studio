import { Button, Checkbox, Select, Switch, Tooltip } from '@radix-ui/themes'
import { IconAction, interactive } from '../controls'
import {
  CheckCircledIcon,
  CrossCircledIcon,
  Cross2Icon,
  OpenInNewWindowIcon,
  ReloadIcon,
  QuestionMarkCircledIcon,
  TargetIcon,
} from '@radix-ui/react-icons'
import { useState, type ReactNode } from 'react'
import { contractLabel } from '../watchlists'
import type { Contract, OpportunityFeed, Watchlist } from '../types'
import { formatCandleTime } from './candle-history'
import { usePeriodAnalysis, type PeriodAnalysis } from './usePeriodAnalysis'
import {
  concludeOpportunity,
  emaRelationLabel,
  matchesOpportunityFilter,
  operationDirection,
  trendDirection,
  trendDirectionLabel,
  trendSegmentLabel,
  type PeriodResult,
} from './opportunity-conclusion'

function ConclusionLabel({ result }: { result: PeriodResult }) {
  return (
    <span
      className={
        result.direction === 'bullish'
          ? 'inline-block rounded bg-red-50 px-2 py-1 font-semibold text-red-700'
          : result.direction === 'bearish'
            ? 'inline-block rounded bg-green-50 px-2 py-1 font-semibold text-green-700'
            : 'text-slate-500'
      }
    >
      {result.label}
    </span>
  )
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
  if (opening)
    return (
      <div className="space-y-2 leading-5">
        <p>开多机会：5F 趋势方向为多头、空头受阻或多头（空转多），最近形态为阳包阴或滞跌。</p>
        <p>开空机会：5F 趋势方向为空头、多头受阻或空头（多转空），最近形态为阴包阳或滞涨。</p>
        <p>5F 包含 / 影线可使用实时 K 线；与预备池独立判断。</p>
      </div>
    )
  return (
    <div className="space-y-2 leading-5">
      <div>
        <p className="font-semibold">{opening ? '开多机会' : '多头机会'}</p>
        <p>30F 线段类型为多头趋势推动段或多头趋势回调段潜在反转。</p>
        <p>
          30F 已收盘「包含 / 影线」最近 3 条中，最新一条为阳包阴或滞跌，且至少 1
          条阳包阴或滞跌放量，天量也计入。
        </p>
      </div>
      <div>
        <p className="font-semibold">{opening ? '开空机会' : '空头机会'}</p>
        <p>30F 线段类型为空头趋势推动段或空头趋势回调段潜在反转。</p>
        <p>
          30F 已收盘「包含 / 影线」最近 3 条中，最新一条为阴包阳或滞涨，且至少 1
          条阴包阳或滞涨放量，天量也计入。
        </p>
      </div>
      <p>预备池和机会池独立判断，同时勾选时取交集。</p>
    </div>
  )
}

function CandleHistory({ analysis }: { analysis: PeriodAnalysis }) {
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
  opportunitiesOnly: boolean
  openingsOnly: boolean
  adxFilter: boolean
}) {
  const mode = auto ? 'auto' : 'snapshot'
  const a = usePeriodAnalysis(symbol, 300, feed, mode)
  const b = usePeriodAnalysis(symbol, 1800, feed, mode)
  const operation = operationDirection(b.conclusion)
  const trend = trendDirection(b.conclusion)
  const trendLabel = trendDirectionLabel(b.conclusion)
  const segmentLabel =
    trend && b.segmentDirection
      ? trendSegmentLabel(trend, b.segmentDirection, b.segmentType)
      : b.developing
  const segmentAligned =
    trend && b.segmentDirection && (trend === 'bullish') === (b.segmentDirection === 'up')
  const highlightSegment =
    trend &&
    b.segmentDirection &&
    b.segmentType &&
    ((segmentAligned && b.segmentType === 'continuing') ||
      (!segmentAligned && b.segmentType === 'signal'))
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
                title={a.status}
              >
                {a.status}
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
        { text: emaRelationLabel(b.conclusion) },
        {
          text: b.structure,
          kind: trend === 'bullish' ? -1 : trend === 'bearish' ? 1 : undefined,
        },
        {
          text:
            operation === 'bullish'
              ? (trendLabel ?? '多头')
              : operation === 'bearish'
                ? (trendLabel ?? '空头')
                : b.conclusion.status === 'loading'
                  ? '加载中…'
                  : b.conclusion.status === 'error'
                    ? '行情异常'
                    : b.conclusion.status === 'conflict'
                      ? '信号冲突'
                      : '数据不足',
          kind: trend === 'bullish' ? -1 : trend === 'bearish' ? 1 : undefined,
        },
        {
          text: highlightSegment ? (
            <ConclusionLabel result={{ direction: trend, label: segmentLabel }} />
          ) : (
            segmentLabel
          ),
        },
        { text: b.adx ?? '—' },
        { text: b.macd },
        { text: <CandleHistory analysis={b} /> },
        { text: <ConclusionLabel result={conclusion.preparation} /> },
        { text: emaRelationLabel(a.conclusion) },
        { text: a.structure, kind: a.structureKind },
        { text: a.macd },
        { text: <CandleHistory analysis={a} /> },
      ].map(({ text, kind }, index) => (
        <td
          key={index}
          className={`border-b border-slate-100 px-2.5 py-3 align-middle text-xs leading-5 wrap-break-word ${index === 8 ? 'border-l border-l-slate-200/80' : ''} ${kind === -1 ? 'font-medium text-red-600' : kind === 1 ? 'font-medium text-green-700' : 'text-slate-600'}`}
        >
          {text}
        </td>
      ))}
      <td
        className={`sticky right-0 z-10 border-b border-l border-slate-200 px-2.5 py-3 align-middle text-xs font-medium shadow-[-3px_0_8px_-6px_rgba(15,23,42,0.22)] ${current ? 'bg-teal-50' : 'bg-white group-hover:bg-slate-50'} text-slate-500`}
      >
        <ConclusionLabel result={conclusion.openingResult} />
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
  standalone = false,
}: {
  lists: Watchlist[]
  activeListId?: number
  onListSelect: (id: number) => void
  contracts: Contract[]
  symbol: string
  onSelect: (symbol: string) => void
  feed: OpportunityFeed
  onClose: () => void
  standalone?: boolean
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
      className={
        standalone
          ? 'flex min-h-0 min-w-0 flex-1 flex-col bg-white'
          : 'absolute inset-y-0 right-11 z-10 flex w-[min(58rem,calc(100%-2.75rem))] flex-col border-l border-slate-200 bg-white shadow-lg shadow-slate-900/5 md:static md:shadow-none md:w-[min(58rem,65%)] md:shrink-0'
      }
    >
      <header
        className={`flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 ${
          standalone ? 'max-h-[45dvh] overflow-y-auto px-3 py-2.5 sm:px-5 sm:py-3' : 'px-3 py-2.5'
        }`}
      >
        <h2 className="mr-auto flex items-center gap-2 text-sm font-semibold text-slate-900">
          <TargetIcon className="text-teal-700" />
          机会扫描
        </h2>
        {!standalone && (
          <IconAction
            label="新标签打开机会扫描"
            onClick={() => {
              const query = activeListId === undefined ? '' : `?list=${activeListId}`
              window.open(`/opportunity-scan${query}`, '_blank', 'noopener,noreferrer')
            }}
          >
            <OpenInNewWindowIcon />
          </IconAction>
        )}
        {!standalone && (
          <IconAction label="关闭机会扫描" onClick={onClose}>
            <Cross2Icon />
          </IconAction>
        )}
        <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2">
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
              机会池
            </label>
            <FilterHelp label="机会池筛选条件" content={<OpportunityConditions opening />} />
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
      <div className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain [scrollbar-width:thin]">
        <table className="w-full min-w-[1504px] table-fixed border-separate border-spacing-0 text-left text-sm">
          <colgroup>
            <col className="w-[110px]" />
            <col className="w-[94px]" />
            <col className="w-[116px]" />
            <col className="w-[114px]" />
            <col className="w-[140px]" />
            <col className="w-[80px]" />
            <col className="w-[82px]" />
            <col className="w-[150px]" />
            <col className="w-[88px]" />
            <col className="w-[94px]" />
            <col className="w-[116px]" />
            <col className="w-[82px]" />
            <col className="w-[150px]" />
            <col className="w-[88px]" />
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
                colSpan={8}
                scope="colgroup"
                className="border-b border-slate-200 px-4 py-2 text-xs font-semibold text-slate-800"
              >
                30 分钟
              </th>
              <th
                colSpan={5}
                scope="colgroup"
                className="border-b border-l border-slate-200 px-4 py-2 text-xs font-semibold text-slate-800"
              >
                5 分钟
              </th>
            </tr>
            <tr>
              {[
                '均线关系',
                '最新线段结构',
                '趋势方向',
                '30F 线段类型',
                'ADX 状态',
                'MACD',
                '包含 / 影线',
                '结论',
                '均线关系',
                '最新线段结构',
                'MACD',
                '包含 / 影线',
                '结论',
              ].map((title, index) => (
                <th
                  key={`${index}-${title}`}
                  scope="col"
                  className={`border-b border-slate-200 px-2.5 py-2 font-normal whitespace-nowrap ${index === 8 ? 'border-l border-l-slate-200' : ''} ${index === 12 ? 'sticky right-0 z-30 border-l bg-slate-50 shadow-[-3px_0_8px_-6px_rgba(15,23,42,0.22)]' : ''}`}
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
                  key={`${code}-${auto}-${revision}`}
                  symbol={code}
                  name={contracts.find((item) => item.symbol === code)?.name ?? contractLabel(code)}
                  current={code === symbol}
                  onSelect={onSelect}
                  feed={feed}
                  auto={auto}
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
