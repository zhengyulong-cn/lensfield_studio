import type { CandleSignalFlags } from '../chart/indicators/candle-signals.ts'
import type { AdxState } from '../chart/indicators/adx.ts'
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
  latestCandle?: CandleSignalFlags
  ema20?: number
  ema120?: number
}
export type Direction = 'bullish' | 'bearish'
export type ThirtyMinuteResult = { direction: Direction | null; label: string }

/** Resistance takes precedence over the EMA direction. */
export function operationDirection(analysis: ConclusionAnalysis): Direction | null {
  if (['loading', 'error', 'empty', 'conflict'].includes(analysis.status)) return null
  if (analysis.structure && isResistanceStructure(analysis.structure))
    return analysis.structure.kind === 1 ? 'bearish' : 'bullish'
  if (!Number.isFinite(analysis.ema20) || !Number.isFinite(analysis.ema120)) return null
  return analysis.ema20! >= analysis.ema120! ? 'bullish' : 'bearish'
}

/** The directional setup requires the 30-minute direction, ADX, MACD and latest candle. */
export function assessThirtyMinute(analysis: ConclusionAnalysis): ThirtyMinuteResult {
  if (analysis.status === 'loading') return { direction: null, label: '30F加载中' }
  if (analysis.status === 'error') return { direction: null, label: '30F行情异常' }
  if (analysis.status === 'empty' || analysis.macd === '数据不足')
    return { direction: null, label: '30F数据不足' }
  if (analysis.status === 'conflict') return { direction: null, label: '30F信号冲突' }
  const direction = operationDirection(analysis)
  if (!direction) return { direction: null, label: '30F数据不足' }
  if (!analysis.adx) return { direction: null, label: '30F ADX状态待确认' }
  if (!['低位发散', '高位发散', '超低位沉寂'].includes(analysis.adx))
    return { direction: null, label: '暂无机会' }
  const bullish = direction === 'bullish'
  const macdMatches = bullish
    ? analysis.macd === '绿柱减弱' || analysis.macd === '红柱增强'
    : analysis.macd === '红柱减弱' || analysis.macd === '绿柱增强'
  if (!macdMatches) return { direction: null, label: '暂无机会' }
  const signal = analysis.latestCandle
  if (!signal) return { direction: null, label: '30F数据不足' }
  const up = signal.rawBullishEngulfing || signal.longLowerShadow
  const down = signal.rawBearishEngulfing || signal.longUpperShadow
  if (up && down) return { direction: null, label: '30F信号冲突' }
  if ((bullish && up) || (!bullish && down))
    return { direction: bullish ? 'bullish' : 'bearish', label: bullish ? '多头机会' : '空头机会' }
  if (!signal.shadowReady) return { direction: null, label: '30F影线数据不足' }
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

export function concludeOpportunity(
  thirty: ConclusionAnalysis,
  five: ConclusionAnalysis,
): ThirtyMinuteResult & { detail?: string } {
  const result = assessThirtyMinute(thirty)
  if (!result.direction) return result
  if (matchesFiveMinuteStructure(five, result.direction))
    return { ...result, label: result.direction === 'bullish' ? '开多机会' : '开空机会' }
  const detail =
    five.status === 'loading'
      ? '5F加载中'
      : five.status === 'error'
        ? '5F行情异常'
        : five.status === 'empty' || five.status === 'insufficient'
          ? '5F数据不足'
          : five.status === 'conflict'
            ? '5F信号冲突'
            : '5F结构未确认'
  return { ...result, detail }
}

/** The opening signal is a subset of the directional opportunity. */
export function matchesOpportunityFilter(
  direction: Direction | null,
  opening: boolean,
  opportunitiesOnly: boolean,
  openingsOnly: boolean,
): boolean {
  if (!opportunitiesOnly && !openingsOnly) return true
  return direction !== null && (opportunitiesOnly || (openingsOnly && opening))
}
