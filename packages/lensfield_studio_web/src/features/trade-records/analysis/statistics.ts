import type { Trade } from '../model.ts'
import { calcTradeDay, shanghaiTime } from './trade-day.ts'

export type ClosedTrade = {
  trade: Trade
  time: string
  day: string
  net: number | null
}

export type TradingDay = {
  day: string
  trades: ClosedTrade[]
  net: number
  missing: number
}

const cents = (amount: number) => Math.round(amount * 100)

/** Daily net is stored in cents; initial capital is in yuan. */
export function dailyReturn(day: TradingDay | undefined, capital: number | null): number | null {
  return returnOnInitialCapital(day?.net ?? 0, day?.missing ?? 0, capital)
}

export function returnOnInitialCapital(
  net: number,
  missing: number,
  capital: number | null,
): number | null {
  const initial = Number(capital)
  if (capital === null || !Number.isFinite(initial) || initial <= 0 || missing > 0) return null
  return net / initial
}

export function analyzeTrades(trades: Trade[]) {
  let fees = 0
  const closed: ClosedTrade[] = []
  for (const trade of trades) {
    fees += cents(trade.fee)
    if (!trade.close_time) continue
    const time = shanghaiTime(trade.close_time)
    closed.push({
      trade,
      time,
      day: calcTradeDay(time),
      net: trade.profit === null ? null : cents(trade.profit) - cents(trade.fee),
    })
  }
  closed.sort((a, b) => a.time.localeCompare(b.time) || a.trade.id - b.trade.id)

  const days = new Map<string, TradingDay>()
  const points: { record: ClosedTrade; net: number; cumulative: number }[] = []
  let wins = 0,
    losses = 0,
    gains = 0,
    lossAmount = 0
  let net = 0,
    peak = 0,
    drawdown = 0
  for (const record of closed) {
    let daily = days.get(record.day)
    if (!daily) {
      daily = { day: record.day, trades: [], net: 0, missing: 0 }
      days.set(record.day, daily)
    }
    daily.trades.push(record)
    if (record.net === null) {
      daily.missing++
      continue
    }
    daily.net += record.net
    if (record.net > 0) {
      wins++
      gains += record.net
    } else if (record.net < 0) {
      losses++
      lossAmount -= record.net
    }
    net += record.net
    peak = Math.max(peak, net)
    drawdown = Math.max(drawdown, peak - net)
    points.push({ record, net: record.net, cumulative: net })
  }

  const averageWin = wins ? gains / wins : null
  const averageLoss = losses ? lossAmount / losses : null
  return {
    days,
    points,
    fees,
    net,
    wins,
    losses,
    gains,
    lossAmount,
    drawdown,
    openCount: trades.length - closed.length,
    missing: closed.length - points.length,
    flat: points.length - wins - losses,
    winRate: wins + losses ? wins / (wins + losses) : null,
    averageWin,
    averageLoss,
    payoff: averageWin !== null && averageLoss !== null ? averageWin / averageLoss : null,
    profitFactor: lossAmount ? gains / lossAmount : gains ? Infinity : null,
  }
}

export type TradeStats = ReturnType<typeof analyzeTrades>

export function summarizeDays(days: TradingDay[]) {
  return days.reduce(
    (sum, day) => ({
      count: sum.count + day.trades.length,
      missing: sum.missing + day.missing,
      net: sum.net + day.net,
    }),
    { count: 0, missing: 0, net: 0 },
  )
}
