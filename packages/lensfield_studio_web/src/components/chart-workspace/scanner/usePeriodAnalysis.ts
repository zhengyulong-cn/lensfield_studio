import { useEffect, useMemo, useState } from 'react'
import { mergeCandles } from '../market'
import type { KlineChartData, LiveCandle, OpportunityFeed } from '../types'
import { calculateSegments } from '../chart/indicators/segment/segment'
import { formatStructureLabel } from '../chart/indicators/segment/structure'
import { calculateDevelopingStructure } from '../chart/indicators/segment/developing-structure'
import { calculateMacd } from '../chart/indicators/macd'
import { calculateAdx, calculateAdxState } from '../chart/indicators/adx'
import { calculateEma } from '../chart/indicators/ema'
import { calculateCandleSignalFlags } from '../chart/indicators/candle-signals'
import { classifyVolume } from '../chart/indicators/volume'
import { selectCandleHistory } from './candle-history'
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

function usePeriod(symbol: string, interval: number, feed: OpportunityFeed, auto: boolean) {
  const [data, setData] = useState<PeriodData>(initial)
  useEffect(() => {
    let stopped = false
    let stop: (() => void) | undefined
    let snapshotTimer: ReturnType<typeof setTimeout> | undefined
    let flushTimer: ReturnType<typeof setTimeout> | undefined
    let pendingLive: LiveCandle | null | undefined
    stop = feed(symbol, interval, (update) => {
      if (stopped) return
      const status = update.status
      if (status) setData((old) => (old.status === status ? old : { ...old, status }))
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
  }, [symbol, interval, feed, auto])
  return data
}

function macdState(bars: KlineChartData[]): MacdState {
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
  return macd
}

function candleHistory(candleBars: KlineChartData[]) {
  const flags = calculateCandleSignalFlags(candleBars)
  const volumes = classifyVolume(
    candleBars.map(({ volume, ...bar }) => ({
      ...bar,
      customValues: volume === undefined ? bar.customValues : { ...bar.customValues, volume },
    })),
  )
  return selectCandleHistory(candleBars, flags, volumes)
}

export type PeriodAnalysis = {
  structure: string
  structureKind?: 1 | -1
  developing: string
  macd: string
  adx?: string
  candleStatus?: string
  conclusion: ConclusionAnalysis
  segmentDirection?: 'up' | 'down'
  segmentType?: 'continuing' | 'signal'
}

function analyze(
  data: PeriodData,
  isThirtyMinute: boolean,
  auto: boolean,
  watchlist: boolean,
  closedSignals: ReturnType<typeof candleHistory>,
): PeriodAnalysis {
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
  const macd = watchlist ? '数据不足' : macdState(bars)
  const adxState = isThirtyMinute && !watchlist ? calculateAdxState(calculateAdx(bars)) : null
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
    recentCandles: isThirtyMinute ? closedSignals : watchlist ? [] : candleHistory(bars),
    ema20: calculateEma(bars, 20).at(-1)?.value,
    ema120: calculateEma(bars, 120).at(-1)?.value,
    ...((developing.type === 'signal' || developing.type === 'continuing') && {
      segmentDirection: developing.direction,
      segmentType: developing.type,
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
    segmentDirection: 'direction' in developing ? developing.direction : undefined,
    segmentType:
      developing.type === 'signal' || developing.type === 'continuing'
        ? developing.type
        : undefined,
    macd,
    adx,
    conclusion,
  }
}

export function usePeriodAnalysis(
  symbol: string,
  interval: 300 | 1800,
  feed: OpportunityFeed,
  mode: 'watchlist' | 'auto' | 'snapshot',
) {
  const auto = mode !== 'snapshot'
  const data = usePeriod(symbol, interval, feed, auto)
  const closedSignals = useMemo(() => candleHistory(data.closedHistory), [data.closedHistory])
  const analysis = useMemo(
    () => analyze(data, interval === 1800, auto, mode === 'watchlist', closedSignals),
    [data, interval, auto, mode, closedSignals],
  )
  return { ...analysis, status: data.status }
}
