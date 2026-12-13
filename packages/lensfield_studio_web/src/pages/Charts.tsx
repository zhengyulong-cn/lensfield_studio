import { Spinner } from '@radix-ui/themes'
import ChartWorkspace from '../components/chart-workspace'
import { useReducer, useState } from 'react'
import type { WatchlistData } from '../components/chart-workspace/types'
import { firstWatchlistSymbol } from '../components/chart-workspace/watchlists'
import { useChartMarketData } from '../features/chart-data/useChartMarketData'
import { scanSignals, useContracts, useWatchlists } from '../features/chart-data/workspaceData'
import { opportunityFeed } from '../features/chart-data/opportunityFeed'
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
  const periods = visiblePeriods(layout)
  const market5 = useChartMarketData(symbol, 300, !!symbol && periods.has(300))
  const market15 = useChartMarketData(symbol, 900, !!symbol && periods.has(900))
  const market30 = useChartMarketData(symbol, 1800, !!symbol && periods.has(1800))
  const market60 = useChartMarketData(symbol, 3600, !!symbol && periods.has(3600))
  const market180 = useChartMarketData(symbol, 10800, !!symbol && periods.has(10800))
  const markets = { 300: market5, 900: market15, 1800: market30, 3600: market60, 10800: market180 }
  const contracts = useContracts()
  return (
    <ChartWorkspace
      symbol={symbol}
      onSymbolChange={setSymbol}
      layout={layout}
      onLayoutAction={dispatchLayout}
      markets={markets}
      contracts={contracts}
      watchlists={watchlists}
      scanSignals={scanSignals}
      opportunityFeed={opportunityFeed}
    />
  )
}
