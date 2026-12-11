import ChartWorkspace from '../components/chart-workspace'
import { useState } from 'react'
import { contractKey } from '../components/chart-workspace/watchlists'
import { useChartMarketData } from '../features/chart-data/useChartMarketData'
import { scanSignals, useContracts, useWatchlists } from '../features/chart-data/workspaceData'

export default function Charts() {
  const [symbol, setSymbol] = useState(contractKey({ exchange: 'DCE', contract: 'jm2701' }))
  const [period, setPeriod] = useState(300)
  const market = useChartMarketData(symbol, period)
  const contracts = useContracts()
  const watchlists = useWatchlists()
  return (
    <main className="flex h-[calc(100dvh-3rem-1px)] min-h-0 shrink-0">
      <ChartWorkspace
        symbol={symbol}
        period={period}
        onSymbolChange={setSymbol}
        onPeriodChange={setPeriod}
        market={market}
        contracts={contracts}
        watchlists={watchlists}
        scanSignals={scanSignals}
      />
    </main>
  )
}
