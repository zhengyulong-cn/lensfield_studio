import { Spinner } from '@radix-ui/themes'
import ChartWorkspace from '../components/chart-workspace'
import { useMemo, useReducer, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { WatchlistData } from '../components/chart-workspace/types'
import { firstWatchlistSymbol } from '../components/chart-workspace/watchlists'
import { useChartMarketData } from '../features/chart-data/useChartMarketData'
import { useContracts, useWatchlists } from '../features/chart-data/workspaceData'
import { opportunityFeed } from '../features/chart-data/opportunityFeed'
import TradeReviewPanel from '../features/trade-records/TradeReviewPanel'
import type { Trade } from '../features/trade-records/model'
import { tradesQuery } from '../features/trade-records/api'
import { reviewSymbols } from '../features/trade-records/review'
import { request } from '../apis/request'
import type { KlineStats } from '../features/data-management/contracts'
import {
  initialLayoutState,
  reduceLayout,
  visiblePeriods,
} from '../components/chart-workspace/layout/layout'

export default function Charts() {
  const watchlists = useWatchlists()
  return (
    <main className="flex h-[calc(100dvh-3rem-1px)] min-h-0 min-w-0 shrink-0 overflow-hidden">
      {watchlists.pending ? (
        <div
          role="status"
          className="flex flex-1 items-center justify-center bg-white text-sm text-slate-500"
        >
          <Spinner size="2" className="mr-2" />
          正在加载自选列表…
        </div>
      ) : (
        <ChartsContent watchlists={watchlists} />
      )}
    </main>
  )
}

function ChartsContent({ watchlists }: { watchlists: WatchlistData }) {
  const [symbol, setSymbol] = useState(() => firstWatchlistSymbol(watchlists.lists))
  const [layout, dispatchLayout] = useReducer(reduceLayout, initialLayoutState)
  const [trade, setTrade] = useState<Trade>()
  const exitReview = () => setTrade(undefined)
  const periods = visiblePeriods(layout)
  const contracts = useContracts()
  const records = useQuery({ ...tradesQuery(trade?.account_id ?? 0), enabled: !!trade })
  const stored = useQuery({
    queryKey: ['market-data', 'contracts'],
    queryFn: ({ signal }) => request<KlineStats[]>('/market-data/contracts', { signal }),
    enabled: !!trade,
  })
  const reviewTrades = useMemo(() => {
    if (!trade) return undefined
    const resolve = reviewSymbols(contracts.items, stored.data ?? [])
    return (records.data ?? []).filter(
      (record) => resolve(record.contract)?.toLowerCase() === symbol.toLowerCase(),
    )
  }, [trade, records.data, contracts.items, stored.data, symbol])
  const market5 = useChartMarketData(symbol, 300, !!symbol && periods.has(300), trade, reviewTrades)
  const market15 = useChartMarketData(
    symbol,
    900,
    !!symbol && periods.has(900),
    trade,
    reviewTrades,
  )
  const market30 = useChartMarketData(
    symbol,
    1800,
    !!symbol && periods.has(1800),
    trade,
    reviewTrades,
  )
  const market60 = useChartMarketData(
    symbol,
    3600,
    !!symbol && periods.has(3600),
    trade,
    reviewTrades,
  )
  const market180 = useChartMarketData(
    symbol,
    10800,
    !!symbol && periods.has(10800),
    trade,
    reviewTrades,
  )
  const markets = { 300: market5, 900: market15, 1800: market30, 3600: market60, 10800: market180 }
  function selectContract(value: string) {
    exitReview()
    setSymbol(value)
  }
  return (
    <ChartWorkspace
      symbol={symbol}
      onSymbolChange={selectContract}
      review={{
        selectedId: trade?.id,
        onExit: exitReview,
        renderPanel: (close) => (
          <TradeReviewPanel
            contracts={contracts}
            selected={trade}
            onClose={close}
            onClear={exitReview}
            onSelect={(value, record) => {
              setSymbol(value)
              setTrade(record)
            }}
          />
        ),
      }}
      layout={layout}
      onLayoutAction={dispatchLayout}
      markets={markets}
      contracts={contracts}
      watchlists={watchlists}
      opportunityFeed={opportunityFeed}
    />
  )
}
