import { useState } from 'react'
import ConfirmDialog from '../ConfirmDialog'
import ChartPane from './ChartPane'
import ContractSearchDialog from './contracts/ContractSearchDialog'
import Sidebar from './watchlist/Sidebar'
import Toolbar from './Toolbar'
import WatchlistContextMenu from './watchlist/WatchlistContextMenu'
import WatchlistNameDialog from './watchlist/WatchlistNameDialog'
import SignalScannerDialog from './scanner/SignalScannerDialog'
import type { ChartMarketData, ContractData, ScanSignals, WatchlistData } from './types'
export type {
  ChartMarketData,
  Contract,
  ContractData,
  KlineChartData,
  LiveCandle,
  Quote,
  ScanResult,
  ScanSignals,
  Watchlist,
  WatchlistCommand,
  WatchlistData,
} from './types'

export type ChartWorkspaceProps = {
  symbol: string
  period: number
  onSymbolChange: (symbol: string) => void
  onPeriodChange: (period: number) => void
  contracts: ContractData
  market: ChartMarketData
  watchlists: WatchlistData
  scanSignals: ScanSignals
}

export default function ChartWorkspace({
  symbol,
  period,
  onSymbolChange,
  onPeriodChange,
  contracts: contractData,
  market,
  watchlists,
  scanSignals,
}: ChartWorkspaceProps) {
  const contracts = contractData.items
  const replayKey = JSON.stringify([symbol, period])
  const [replayState, setReplayState] = useState<{
    key: string
    mode: 'off' | 'selecting' | 'active'
  }>({ key: replayKey, mode: 'off' })
  if (replayState.key !== replayKey) setReplayState({ key: replayKey, mode: 'off' })
  const replayMode = replayState.key === replayKey ? replayState.mode : 'off'
  const setReplayMode = (mode: 'off' | 'selecting' | 'active') =>
    setReplayState({ key: replayKey, mode })
  const [enabledIndicators, setEnabledIndicators] = useState<string[]>([])
  const [watchlistOpen, setWatchlistOpen] = useState(true)
  const [searchOpen, setSearchOpen] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [activeListId, setActiveListId] = useState<number>()
  const [ordering, setOrdering] = useState(false)
  const [nameDialog, setNameDialog] = useState<{ id?: number; name: string } | null>(null)
  const [deleteList, setDeleteList] = useState<number | null>(null)
  const lists = watchlists.lists
  const selectedListId = lists.some((list) => list.id === activeListId)
    ? activeListId
    : lists[0]?.id

  function createList() {
    setNameDialog({ name: '' })
  }

  function addSymbol(value: string) {
    if (value !== symbol) setReplayMode('off')
    onSymbolChange(value)
  }

  function toggleWatchlist() {
    setWatchlistOpen((value) => !value)
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#f5f6f9] text-slate-700">
      <Toolbar
        period={period}
        onPeriodChange={(value) => {
          if (value !== period) setReplayMode('off')
          onPeriodChange(value)
        }}
        onSearch={() => setSearchOpen(true)}
        onScan={() => setScanOpen(true)}
        replayMode={replayMode}
        onReplay={() => setReplayMode(replayMode === 'selecting' ? 'off' : 'selecting')}
        enabledIndicators={enabledIndicators}
        onIndicatorChange={(id, enabled) =>
          setEnabledIndicators((current) =>
            enabled ? [...new Set([...current, id])] : current.filter((item) => item !== id),
          )
        }
      />
      <div className="relative flex min-h-0 flex-1">
        <WatchlistContextMenu
          lists={lists}
          symbol={symbol}
          onAdd={(id, value) => void watchlists.change({ type: 'add', id, symbol: value })}
          onMove={() => {}}
          onRemove={() => {}}
        >
          <div className="flex min-h-0 min-w-0 flex-1">
            <ChartPane
              symbol={symbol}
              interval={period}
              enabledIndicators={enabledIndicators}
              replayMode={replayMode}
              onReplayModeChange={setReplayMode}
              market={market}
            />
          </div>
        </WatchlistContextMenu>
        <Sidebar
          contracts={contracts}
          symbol={symbol}
          open={watchlistOpen}
          onToggle={toggleWatchlist}
          onSelect={addSymbol}
          lists={lists}
          activeListId={selectedListId}
          onListSelect={setActiveListId}
          onCreateList={createList}
          onRenameList={(id, name) => setNameDialog({ id, name })}
          onDeleteList={setDeleteList}
          onMove={(from, to, value) =>
            void watchlists.change({ type: 'move', id: from, symbol: value, targetListId: to })
          }
          onRemove={(id, value) => void watchlists.change({ type: 'remove', id, symbol: value })}
          subscribeQuotes={watchlists.subscribeQuotes}
          ordering={ordering}
          onReorder={async (id, movedSymbol, targetIndex) => {
            setOrdering(true)
            try {
              await watchlists.change({ type: 'reorder', id, symbol: movedSymbol, targetIndex })
            } finally {
              setOrdering(false)
            }
          }}
        />
      </div>
      {watchlists.error && (
        <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-700">
          {watchlists.error}
        </p>
      )}
      <ContractSearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={addSymbol}
        contracts={contracts}
        contractData={contractData}
        symbol={symbol}
      />
      {scanOpen && (
        <SignalScannerDialog
          open
          onClose={() => setScanOpen(false)}
          lists={lists}
          initialListId={selectedListId}
          scanSignals={scanSignals}
        />
      )}
      {nameDialog && (
        <WatchlistNameDialog
          initialName={nameDialog.name}
          editing={nameDialog.id !== undefined}
          onClose={() => setNameDialog(null)}
          onSave={(name) => {
            void watchlists.change(
              nameDialog.id === undefined
                ? { type: 'create', name }
                : { type: 'rename', id: nameDialog.id, name },
            )
            setNameDialog(null)
          }}
        />
      )}
      <ConfirmDialog
        open={deleteList !== null}
        title="删除自选列表"
        description="确定删除这个自选列表及其中的合约吗？"
        onClose={() => setDeleteList(null)}
        onConfirm={() => {
          if (deleteList !== null) void watchlists.change({ type: 'delete', id: deleteList })
          setDeleteList(null)
        }}
      />
    </div>
  )
}
