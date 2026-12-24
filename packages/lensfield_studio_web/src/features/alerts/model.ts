import type { ContractRef } from '../../components/chart-workspace/watchlists'

export const conditions = {
  price_up: '价格上穿',
  price_down: '价格下穿',
  price_cross: '价格穿过',
  channel_enter: '进入通道',
  channel_exit: '离开通道',
  bullish: '阳包阴 / 滞跌',
  bearish: '阴包阳 / 滞涨',
  ema_up: 'EMA20 上穿 EMA120',
  ema_down: 'EMA20 下穿 EMA120',
  macd_up: 'MACD 金叉',
  macd_down: 'MACD 死叉',
}
export const periods: Record<number, string> = {
  300: '5F',
  900: '15F',
  1800: '30F',
  3600: '1H',
  10800: '3H',
}
export const frequencies = { once: '仅提醒一次', bar: '每根 K 线一次', daily: '每日一次' }
export type Kind = keyof typeof conditions | 'position'
export type Rule = ContractRef & {
  id: number
  kind: Kind
  config: {
    period?: number
    price?: string
    lower_price?: string
    upper_price?: string
    cost?: string
    stop_price?: string
    direction?: 'long' | 'short'
  }
  frequency: keyof typeof frequencies
  days: 1 | 3 | 7
  expires_at: string
  realtime: boolean
  enabled: boolean
  triggered: boolean
}
export type AlertLog = ContractRef & {
  id: number
  rule_id: number
  kind: Kind
  time: string
  price: number
  reason: string
}
export const rulesKey = ['alerts', 'rules']
export const logsKey = ['alerts', 'logs']
export const stamp = (value: string) => value.replace('T', ' ').slice(0, 19)
export const source = (kind: Kind) => (kind === 'position' ? '持仓监控' : '基础监控')
