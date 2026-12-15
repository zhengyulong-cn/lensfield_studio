import { calculateCandleSignalFlags } from '../../components/chart-workspace/chart/indicators/candle-signals.ts'
import { calculateSegments } from '../../components/chart-workspace/chart/indicators/segment/segment.ts'
import { calculateDevelopingStructure } from '../../components/chart-workspace/chart/indicators/segment/developing-structure.ts'
import {
  formatStructureLabel,
  isResistanceStructure,
  type StructureSignal,
} from '../../components/chart-workspace/chart/indicators/segment/structure.ts'
import type { KlineChartData } from '../../components/chart-workspace/types'
import type { Position, Trigger } from './model.ts'

type Signal = { against: Position['direction']; reason: string }

export function stopSignal(position: Position, price: number, timestamp: number): Trigger | null {
  const long = position.direction === 'long'
  if (long ? price > position.stop_price : price < position.stop_price) return null
  return {
    kind: 'stop',
    // Quotes are timestamped in seconds. Use the end of their 5-minute bucket.
    bar_time: (Math.floor(timestamp / 300) + 1) * 300,
    price,
    reason: `最新价 ${price.toFixed(2)} ${long ? '≤' : '≥'} 止损价 ${position.stop_price.toFixed(2)}`,
  }
}

export function candleSignal(bars: KlineChartData[]): Signal | null {
  const latest = calculateCandleSignalFlags(bars).at(-1)
  if (!latest) return null
  const bullish = latest.rawBullishEngulfing || latest.longLowerShadow
  const bearish = latest.rawBearishEngulfing || latest.longUpperShadow
  if (bullish === bearish) return null
  const patterns = [
    latest.rawBullishEngulfing && '阳包阴',
    latest.rawBearishEngulfing && '阴包阳',
    latest.longUpperShadow && '滞涨',
    latest.longLowerShadow && '滞跌',
  ]
  return {
    against: bullish ? 'short' : 'long',
    reason: '30F 出现' + patterns.filter(Boolean).join('、'),
  }
}

export function structureSignal(structure: StructureSignal): Signal {
  const bullish = structure.kind === -1
  const resistance = isResistanceStructure(structure)
  const label = resistance ? (bullish ? '空头受阻' : '多头受阻') : bullish ? '多头结构' : '空头结构'
  return {
    against: bullish ? 'short' : 'long',
    reason: `5F ${label} · ${formatStructureLabel(structure).split(',')[0]}`,
  }
}

export function fiveMinuteSignal(bars: KlineChartData[]): Signal | null {
  const result = calculateDevelopingStructure(bars, calculateSegments(bars))
  if (result.type === 'unavailable' || result.type === 'conflict' || !result.structure) return null
  return structureSignal(result.structure)
}
