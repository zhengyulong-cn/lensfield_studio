import { Spinner } from '@radix-ui/themes'
import ChartWorkspace from '../components/chart-workspace'
import { useMemo, useReducer, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ChartMarketData, WatchlistData } from '../components/chart-workspace/types'
import {
  contractKey,
  contractRef,
  firstWatchlistSymbol,
} from '../components/chart-workspace/watchlists'
import { useChartMarketData } from '../features/chart-data/useChartMarketData'
import { useContracts, useWatchlists } from '../features/chart-data/workspaceData'
import { opportunityFeed } from '../features/chart-data/opportunityFeed'
import TradeReviewPanel from '../features/trade-records/TradeReviewPanel'
import AlertPanel from '../features/alerts/AlertPanel'
import { alertPriceLines, positionLines, rulesQuery } from '../features/alerts/rules'
import type { Trade } from '../features/trade-records/model'
import { tradesQuery } from '../features/trade-records/api'
import { reviewSymbols } from '../features/trade-records/review'
import { request, saveJson } from '../apis/request'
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
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const urlExchange = searchParams.get('exchange')?.trim()
  const urlContract = searchParams.get('contract')?.trim()
  const urlSymbol =
    urlExchange && urlContract ? contractKey({ exchange: urlExchange, contract: urlContract }) : ''
  const symbol = urlSymbol || firstWatchlistSymbol(watchlists.lists)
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
  const rules = useQuery({ ...rulesQuery, refetchInterval: 30000 })
  const lines = useMemo(
    () =>
      trade
        ? undefined
        : [
            ...positionLines(rules.data ?? [], symbol, rules.dataUpdatedAt),
            ...alertPriceLines(rules.data ?? [], symbol, rules.dataUpdatedAt),
          ],
    [rules.data, rules.dataUpdatedAt, symbol, trade],
  )
  const markets: Record<number, ChartMarketData> = {
    300: { ...market5, priceLines: lines },
    900: { ...market15, priceLines: lines },
    1800: { ...market30, priceLines: lines },
    3600: { ...market60, priceLines: lines },
    10800: { ...market180, priceLines: lines },
  }
  const activeMarket = markets[layout.panels[layout.activeId].period]
  function updateContractUrl(value: string) {
    const ref = contractRef(value)
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.set('exchange', ref.exchange)
      next.set('contract', ref.contract)
      return next
    })
  }
  function selectContract(value: string) {
    exitReview()
    updateContractUrl(value)
  }
  async function createPriceAlert(
    targetSymbol: string,
    kind: 'price_up' | 'price_down',
    price: number,
  ) {
    const ref = contractRef(targetSymbol)
    await saveJson('/alerts', 'POST', {
      ...ref,
      kind,
      frequency: 'once',
      days: 3,
      config: { price: price.toFixed(2) },
    })
    await queryClient.invalidateQueries({ queryKey: rulesQuery.queryKey })
  }
  async function updatePriceAlert(id: number, price: number) {
    await saveJson('/alerts/' + id + '/price', 'PATCH', { price: price.toFixed(2) })
    await queryClient.invalidateQueries({ queryKey: rulesQuery.queryKey })
  }
  return (
    <ChartWorkspace
      symbol={symbol}
      onSymbolChange={selectContract}
      renderAlerts={(close) => (
        <AlertPanel
          symbol={symbol}
          latestPrice={activeMarket.price ?? activeMarket.live?.candle.close ?? null}
          symbols={[
            ...new Set(
              [symbol, ...watchlists.lists.flatMap((list) => list.symbols)].filter(Boolean),
            ),
          ]}
          onSelect={selectContract}
          onClose={close}
        />
      )}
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
              updateContractUrl(value)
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
      onCreatePriceAlert={createPriceAlert}
      onUpdatePriceAlert={updatePriceAlert}
    />
  )
}
