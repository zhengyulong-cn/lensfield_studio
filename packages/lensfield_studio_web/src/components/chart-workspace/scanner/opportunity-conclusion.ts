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
export type ConclusionAnalysis = {
  status: AnalysisStatus
  structure: StructureSignal | null
  macd: MacdState
  adx?: AdxState | null
  recentCandles?: CandleHistoryItem[]
  ema20?: number
  ema120?: number
}
export type Direction = 'bullish' | 'bearish'
export type ThirtyMinuteResult = { direction: Direction | null; label: string }

/** Use the recognized structure before falling back to the EMA direction. */
export function operationDirection(analysis: ConclusionAnalysis): Direction | null {
  if (['loading', 'error', 'empty', 'conflict'].includes(analysis.status)) return null
  if (analysis.structure) return analysis.structure.kind === -1 ? 'bullish' : 'bearish'
  if (!Number.isFinite(analysis.ema20) || !Number.isFinite(analysis.ema120)) return null
  return analysis.ema20! >= analysis.ema120! ? 'bullish' : 'bearish'
}

export function trendSegmentLabel(direction: Direction, segment: 'up' | 'down'): string {
  const trend = direction === 'bullish' ? '多头' : '空头'
  const aligned = (direction === 'bullish') === (segment === 'up')
  return trend + (aligned ? '趋势推动段' : '趋势回调段')
}

export function trendDirection(analysis: ConclusionAnalysis): Direction | null {
  const structure = analysis.structure
  if (structure) {
    if (isResistanceStructure(structure)) return structure.kind === -1 ? 'bearish' : 'bullish'
    return structure.kind === -1 ? 'bullish' : 'bearish'
  }
  return operationDirection(analysis)
}

/** Describe the trend represented by the latest segment structure. */
export function trendDirectionLabel(analysis: ConclusionAnalysis): string | null {
  const structure = analysis.structure
  const direction = trendDirection(analysis)
  if (!direction) return null
  if (structure && isResistanceStructure(structure))
    return direction === 'bullish' ? '多头潜在反转' : '空头潜在反转'
  return direction === 'bullish' ? '多头' : '空头'
}

export const segmentTrendLabel = trendDirectionLabel

/** Evaluate the 30-minute direction and completed candle conditions. */
export function assessThirtyMinute(analysis: ConclusionAnalysis): ThirtyMinuteResult {
  if (analysis.status === 'loading') return { direction: null, label: '30F加载中' }
  if (analysis.status === 'error') return { direction: null, label: '30F行情异常' }
  if (analysis.status === 'empty') return { direction: null, label: '30F数据不足' }
  if (analysis.status === 'conflict') return { direction: null, label: '30F信号冲突' }
  const direction = operationDirection(analysis)
  if (!direction) return { direction: null, label: '30F数据不足' }
  const bullish = direction === 'bullish'
  const recent = (analysis.recentCandles ?? []).slice(0, 3)
  if (!recent[0]?.[direction] || recent[0][bullish ? 'bearish' : 'bullish'])
    return { direction: null, label: '暂无机会' }
  const candidates = recent.filter((item) => item[direction])
  if (candidates.some((item) => item.volume === 'high' || item.volume === 'extreme'))
    return { direction, label: bullish ? '多头机会' : '空头机会' }
  if (candidates.some((item) => item.volume === 'unavailable'))
    return { direction: null, label: '30F成交量数据不足' }
  return { direction: null, label: '暂无机会' }
}

/** Both the directional patterns and the corresponding resistance patterns share a pivot kind. */
export function matchesFiveMinuteStructure(
  analysis: ConclusionAnalysis,
  direction: Direction,
): boolean {
  return (
    analysis.status === 'ready' && analysis.structure?.kind === (direction === 'bullish' ? -1 : 1)
  )
}

function matchesLatestCandle(analysis: ConclusionAnalysis, direction: Direction): boolean {
  const latest = analysis.recentCandles?.[0]
  const opposite = direction === 'bullish' ? 'bearish' : 'bullish'
  return !!latest?.[direction] && !latest[opposite]
}

export function concludeOpportunity(
  thirty: ConclusionAnalysis,
  five: ConclusionAnalysis,
): ThirtyMinuteResult & { opening: boolean; detail?: string } {
  const result = assessThirtyMinute(thirty)
  if (!result.direction) return { ...result, opening: false }
  const matchesStructure = matchesFiveMinuteStructure(five, result.direction)
  if (matchesStructure && matchesLatestCandle(five, result.direction))
    return {
      ...result,
      opening: true,
      label: result.direction === 'bullish' ? '开多机会' : '开空机会',
    }
  const detail =
    five.status === 'loading'
      ? '5F加载中'
      : five.status === 'error'
        ? '5F行情异常'
        : five.status === 'empty' || five.status === 'insufficient'
          ? '5F数据不足'
          : five.status === 'conflict'
            ? '5F信号冲突'
            : !matchesStructure
              ? '5F结构未确认'
              : '5F最新形态不符'
  return { ...result, opening: false, detail }
}

/** The opening signal is a subset of the directional opportunity. */
export function matchesOpportunityFilter(
  direction: Direction | null,
  opening: boolean,
  opportunitiesOnly: boolean,
  openingsOnly: boolean,
  adxFilter: boolean,
  adx: AdxState | null | undefined,
): boolean {
  if (adxFilter && (!adx || !['低位发散', '高位发散', '超低位沉寂'].includes(adx))) return false
  if (openingsOnly) return direction !== null && opening
  return !opportunitiesOnly || direction !== null
}
