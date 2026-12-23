import type { UploadedFile } from '../../apis/uploads.ts'
import { calcTradeDay } from './analysis/trade-day.ts'

export type Account = {
  id: number
  name: string
  account: string
  capital: number | null
  volatility_ratio: number | null
  is_default: boolean
}

export function selectedAccount(accounts: Account[], selected?: number): Account | undefined {
  return (
    accounts.find((account) => account.id === selected) ??
    accounts.find((account) => account.is_default) ??
    accounts[0]
  )
}
export type Direction = 'long' | 'short'
export const tradeTags = ['扛单', '错误开仓结构', '情绪化开仓'] as const
export type TradeInput = {
  contract: string
  direction: Direction
  lots: number
  open_time: string
  open_price: number
  close_time: string | null
  close_price: number | null
  fee: number
  profit: number | null
  open_reason: string
  close_reason: string
  reflection: string
  tags: string[]
  screenshots: UploadedFile[]
}
export type Trade = TradeInput & { id: number; account_id: number }

function parseAmount(raw: string, label: string) {
  const value = Number(raw)
  if (!/^-?(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(raw) || !Number.isFinite(value))
    throw new Error(`${label}请输入数字，最多保留两位小数`)
  return value
}

export function tradeFromForm(data: FormData, direction: Direction): TradeInput {
  const field = (name: string) => String(data.get(name) ?? '').trim()
  if (!field('contract')) throw new Error('请输入合约代码')
  const lots = Number(field('lots'))
  if (!Number.isInteger(lots) || lots < 1 || lots > 2147483647) throw new Error('手数必须是正整数')
  const closeTime = field('close_time')
  if (!!closeTime !== !!field('close_price'))
    throw new Error('请同时填写平仓时间和平仓价格，未平仓可全部留空')
  if (closeTime && closeTime < field('open_time')) throw new Error('平仓时间不能早于开仓时间')
  const openPrice = parseAmount(field('open_price'), '开仓价格')
  const closePrice = closeTime ? parseAmount(field('close_price'), '平仓价格') : null
  const fee = parseAmount(field('fee') || '0', '手续费')
  if (openPrice <= 0 || (closePrice !== null && closePrice <= 0))
    throw new Error('开仓价格和平仓价格必须大于 0')
  if (fee < 0) throw new Error('手续费不能为负数')
  return {
    contract: field('contract'),
    direction,
    lots,
    open_time: field('open_time'),
    open_price: openPrice,
    close_time: closeTime || null,
    close_price: closePrice,
    fee,
    profit: field('profit') ? parseAmount(field('profit'), '操作盈亏') : null,
    open_reason: field('open_reason'),
    close_reason: field('close_reason'),
    reflection: field('reflection'),
    tags: data.getAll('tags').map(String),
    screenshots: [],
  }
}

export function displayNumber(value: number | null) {
  return value === null ? '—' : value.toFixed(2)
}

export const displayTime = (time: string) => time.replace('T', ' ')

export function tradeDays(trade: Trade) {
  const openDay = calcTradeDay(trade.open_time)
  const closeDay = trade.close_time && calcTradeDay(trade.close_time)
  return closeDay && closeDay !== openDay ? [openDay, closeDay] : [openDay]
}

export function groupTradesByDay(trades: Trade[]) {
  const groups = new Map<string, Trade[]>()
  for (const trade of trades) {
    for (const day of tradeDays(trade)) {
      const rows = groups.get(day)
      if (rows) rows.push(trade)
      else groups.set(day, [trade])
    }
  }
  return groups
}

export function filterTrades(rows: Trade[], term: string, direction: string) {
  const query = term.trim().toLowerCase()
  return rows.filter(
    (row) =>
      (direction === 'all' || direction === row.direction) &&
      (!query || row.contract.toLowerCase().includes(query) || String(row.id) === query),
  )
}
