import type { KlineChartData } from './chart'

export type { KlineChartData } from './chart'
export type Contract = { symbol: string; name: string }
export type Watchlist = { id: number; name: string; symbols: string[] }

type Signal = { marker: string; markerLabel?: string; time: string; distance: number }
export type ScanResult = {
  exchange: string
  contract: string
  contractName: string
  time?: string
  error?: string
  engulfing?: { signals: Signal[]; shadow_ready: boolean }
  macd?: { state: string; stateLabel?: string }
  adx?: { state: string; stateLabel?: string; adx?: number | string; mode?: string }
  conclusion?: {
    state: string
    stateLabel?: string
    marker?: string
    markerLabel?: string
    distance?: number
    time?: string
  }
}

export type ContractData = {
  items: Contract[]
  pending: boolean
  error: boolean
  retry: () => void
}

export type LiveCandle = { candle: KlineChartData; bucketStart: number | null }
export type ChartMarketData = {
  history: KlineChartData[]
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
  subscribeQuotes: (
    symbols: string[],
    onQuote: (symbol: string, quote: Quote) => void,
  ) => () => void
}
export type ScanSignals = (watchlistId: number) => Promise<ScanResult[]>
export type OpportunityFeed = (
  symbol: string,
  interval: number,
  onUpdate: (data: {
    history?: KlineChartData[]
    live?: LiveCandle | null
    error?: string
    status?: string
  }) => void,
) => () => void
