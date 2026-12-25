import type { AdxState } from '../chart/indicators/adx.ts'
import type { CandleHistoryItem } from './candle-history.ts'
import {
  isResistanceStructure,
  type StructureSignal,
} from '../chart/indicators/segment/structure.ts'

export type MacdState =
  | '红柱增强'
  | '红柱减弱'
  | '绿柱增强'
  | '绿柱减弱'
  | '无连续变化'
  | '数据不足'
export type AnalysisStatus = 'ready' | 'loading' | 'error' | 'empty' | 'conflict' | 'insufficient'
export type Direction = 'bullish' | 'bearish'
export type TrendDirectionLabel =
  | '多头'
  | '空头受阻'
  | '多头（空转多）'
  | '空头'
  | '多头受阻'
  | '空头（多转空）'
export type ConclusionAnalysis = {
  status: AnalysisStatus
  structure: StructureSignal | null
  macd: MacdState
  adx?: AdxState | null
  recentCandles?: CandleHistoryItem[]
  ema20?: number
  ema120?: number
  segmentDirection?: 'up' | 'down'
  segmentType?: 'continuing' | 'signal'
}
export type PeriodResult = { direction: Direction | null; label: string }

export function emaRelationLabel(analysis: ConclusionAnalysis): string {
  const { ema20, ema120 } = analysis
  if (!Number.isFinite(ema20) || !Number.isFinite(ema120)) return '—'
  const relation = ema20! > ema120! ? '>' : ema20! < ema120! ? '<' : '='
  return `EMA20 ${relation} EMA120`
}

export function trendDirectionLabel(analysis: ConclusionAnalysis): TrendDirectionLabel | null {
  if (['loading', 'error', 'empty', 'conflict'].includes(analysis.status)) return null
  const { ema20, ema120, structure } = analysis
  if (structure) {
    const bullish = structure.kind === -1
    if (isResistanceStructure(structure)) return bullish ? '空头受阻' : '多头受阻'
    const hasEma = Number.isFinite(ema20) && Number.isFinite(ema120)
    if (bullish) return hasEma && ema20! < ema120! ? '多头（空转多）' : '多头'
    return hasEma && ema20! > ema120! ? '空头（多转空）' : '空头'
  }
  if (!Number.isFinite(ema20) || !Number.isFinite(ema120)) return null
  return ema20! >= ema120! ? '多头' : '空头'
}

export function trendDirection(analysis: ConclusionAnalysis): Direction | null {
  const label = trendDirectionLabel(analysis)
  if (!label) return null
  switch (label) {
    case '多头':
    case '空头受阻':
    case '多头（空转多）':
      return 'bullish'
    case '空头':
    case '多头受阻':
    case '空头（多转空）':
      return 'bearish'
  }
}

export const operationDirection = trendDirection
export const segmentTrendLabel = trendDirectionLabel

export function trendSegmentLabel(
  direction: Direction,
  segment: 'up' | 'down',
  type: 'continuing' | 'signal' = 'continuing',
): string {
  const trend = direction === 'bullish' ? '多头' : '空头'
  const aligned = (direction === 'bullish') === (segment === 'up')
  return trend + (aligned ? '趋势推动段' : '趋势回调段') + (type === 'signal' ? '潜在反转' : '')
}

export function assessThirtyMinute(analysis: ConclusionAnalysis): PeriodResult {
  if (analysis.status === 'loading') return { direction: null, label: '30F加载中' }
  if (analysis.status === 'error') return { direction: null, label: '30F行情异常' }
  if (analysis.status === 'empty') return { direction: null, label: '30F数据不足' }
  if (analysis.status === 'conflict') return { direction: null, label: '30F信号冲突' }
  const direction = trendDirection(analysis)
  if (!direction || !analysis.segmentDirection || !analysis.segmentType)
    return { direction: null, label: '暂无机会' }
  const aligned = (direction === 'bullish') === (analysis.segmentDirection === 'up')
  if (
    (aligned && analysis.segmentType !== 'continuing') ||
    (!aligned && analysis.segmentType !== 'signal')
  )
    return { direction: null, label: '暂无机会' }
  const recent = (analysis.recentCandles ?? []).slice(0, 3)
  const opposite = direction === 'bullish' ? 'bearish' : 'bullish'
  if (!recent[0]?.[direction] || recent[0][opposite]) return { direction: null, label: '暂无机会' }
  const candidates = recent.filter((item) => item[direction])
  if (candidates.some((item) => item.volume === 'high' || item.volume === 'extreme'))
    return { direction, label: direction === 'bullish' ? '多头机会' : '空头机会' }
  if (candidates.some((item) => item.volume === 'unavailable'))
    return { direction: null, label: '30F成交量数据不足' }
  return { direction: null, label: '暂无机会' }
}

export function matchesFiveMinuteStructure(
  analysis: ConclusionAnalysis,
  direction: Direction,
): boolean {
  return trendDirection(analysis) === direction
}

export function assessFiveMinute(analysis: ConclusionAnalysis): Direction | null {
  const direction = trendDirection(analysis)
  if (!direction) return null
  const latest = analysis.recentCandles?.[0]
  return latest?.[direction] ? direction : null
}

export function assessFiveMinuteResult(analysis: ConclusionAnalysis): PeriodResult {
  if (analysis.status === 'loading') return { direction: null, label: '5F加载中' }
  if (analysis.status === 'error') return { direction: null, label: '5F行情异常' }
  if (analysis.status === 'empty') return { direction: null, label: '5F数据不足' }
  if (analysis.status === 'conflict') return { direction: null, label: '5F信号冲突' }
  const direction = assessFiveMinute(analysis)
  return {
    direction,
    label: direction === 'bullish' ? '开多机会' : direction === 'bearish' ? '开空机会' : '暂无机会',
  }
}

export function concludeOpportunity(thirty: ConclusionAnalysis, five: ConclusionAnalysis) {
  const preparation = assessThirtyMinute(thirty)
  const openingResult = assessFiveMinuteResult(five)
  const openingDirection = openingResult.direction
  return {
    ...preparation,
    preparation,
    openingResult,
    openingDirection,
    opening: openingDirection !== null,
    label: openingDirection
      ? preparation.direction
        ? `${preparation.label} · ${openingResult.label}`
        : openingResult.label
      : preparation.label,
  }
}

export function matchesOpportunityFilter(
  direction: Direction | null,
  opening: boolean,
  opportunitiesOnly: boolean,
  openingsOnly: boolean,
  adxFilter: boolean,
  adx: AdxState | null | undefined,
): boolean {
  if (adxFilter && (!adx || !['低位发散', '高位发散', '超低位沉寂'].includes(adx))) return false
  if (opportunitiesOnly && direction === null) return false
  if (openingsOnly && !opening) return false
  return true
}
