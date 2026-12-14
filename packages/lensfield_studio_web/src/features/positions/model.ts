import type { Direction } from '../trade-records/model'
import type { ContractRef } from '../../components/chart-workspace/watchlists'

export type Condition = 'stop' | 'candle' | 'structure'
export type PositionInput = ContractRef & {
  direction: Direction
  lots: number
  open_time: string
  cost: number
  stop_price: number
  enabled: boolean
  conditions: Condition[]
  days: 3 | 7 | 14
  frequency: 'once' | 'repeat'
  popup: boolean
  sound: boolean
}
export type Position = PositionInput & {
  id: number
  revision: number
  expires_at: string
  closed_at: string | null
  price_tick: number | null
  tick_value: number | null
}
export type Trigger = { kind: Condition; price: number; bar_time: number; reason: string }
export type AlertRecord = Trigger &
  ContractRef & {
    id: number
    position_id: number
    direction: Direction
    triggered_at: string
  }

export const conditionLabels: Record<Condition, string> = {
  stop: '触及止损价',
  candle: '30F 反向形态',
  structure: '5F 反向结构',
}

export const beijingTime = (time: string) => Date.parse(time + '+08:00')
export const beijingNow = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 19)
export const money = (n: number | null) => (n === null ? '—' : n.toFixed(2))
export const localTime = (time: string) => time.replace('T', ' ')

export function isMonitoring(position: Position, now: number) {
  return !position.closed_at && position.enabled && beijingTime(position.expires_at) > now
}

export function floatingProfit(position: Position, price: number | null) {
  const { price_tick, tick_value, direction, lots, cost } = position
  if (price === null || !price_tick || !tick_value) return null
  const delta = Math.round(price * 100) - Math.round(cost * 100)
  const amount = ((delta * lots * tick_value) / price_tick) * (direction === 'long' ? 1 : -1)
  return Math.round(amount) / 100
}
