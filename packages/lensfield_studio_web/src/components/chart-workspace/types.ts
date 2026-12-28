import type { KlineChartData, PriceLine } from './chart'
import type { TradeReview } from './review/review'

export type { KlineChartData } from './chart'
export type Contract = { symbol: string; name: string }
export type Watchlist = { id: number; name: string; symbols: string[] }

export type ContractData = {
  items: Contract[]
  pending: boolean
  error: boolean
  retry: () => void
}

export type LiveCandle = { candle: KlineChartData; bucketStart: number | null }
export type ChartMarketData = {
  priceLines?: PriceLine[]
  history: KlineChartData[]
  review?: TradeReview
  otherReviews?: TradeReview[]
  live: LiveCandle | null
  status: string
  price: number | null
  pending: boolean
  fetching: boolean
  error: boolean
  retry: () => void
}
export type Quote = { price: number; preClose: number | null; time?: string }
export type WatchlistCommand =
  | { type: 'create'; name: string }
  | { type: 'rename'; id: number; name: string }
  | { type: 'delete'; id: number }
  | { type: 'add'; id: number; symbol: string }
  | { type: 'remove'; id: number; symbol: string }
  | { type: 'move'; id: number; symbol: string; targetListId: number }
  | { type: 'reorder'; id: number; symbol: string; targetIndex: number }
export type WatchlistData = {
  lists: Watchlist[]
  error: string
  change: (command: WatchlistCommand) => Promise<void>
  saveContracts: (original: Watchlist[], updated: Watchlist[]) => Promise<void>
  subscribeQuotes: (
    symbols: string[],
    onQuote: (symbol: string, quote: Quote) => void,
  ) => () => void
}
export type OpportunityFeed = (
  symbol: string,
  interval: number,
  onUpdate: (data: {
    refreshing?: boolean
    history?: KlineChartData[]
    closedHistory?: KlineChartData[]
    live?: LiveCandle | null
    error?: string
    status?: string
  }) => void,
) => () => void
