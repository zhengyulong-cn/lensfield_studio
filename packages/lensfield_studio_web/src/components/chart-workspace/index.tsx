import { BarChartIcon } from '@radix-ui/react-icons'
import { useState, type ReactNode } from 'react'
import ConfirmDialog from '../ConfirmDialog'
import ChartGrid from './layout/ChartGrid'
import ContractSearchDialog from './contracts/ContractSearchDialog'
import Sidebar from './watchlist/Sidebar'
import Toolbar from './Toolbar'
import WatchlistContextMenu from './watchlist/WatchlistContextMenu'
import WatchlistNameDialog from './watchlist/WatchlistNameDialog'
import DrawingToolbar from './drawing/DrawingToolbar'
import { DrawingProvider } from './drawing/state'
import { useDrawings } from './drawing/context'
import type { ChartMarketData, ContractData, OpportunityFeed, WatchlistData } from './types'
import { layoutCounts } from './layout/layout'
import type { LayoutAction, LayoutState } from './layout/layout'
export type { ChartLayout, ChartPanel, LayoutAction, LayoutState } from './layout/layout'
export type {
  ChartMarketData,
  Contract,
  ContractData,
  KlineChartData,
  LiveCandle,
  Quote,
  Watchlist,
  WatchlistCommand,
  WatchlistData,
} from './types'

export type ChartWorkspaceProps = {
  symbol: string
  onSymbolChange: (symbol: string) => void
  layout: LayoutState
  onLayoutAction: (action: LayoutAction) => void
  contracts: ContractData
  markets: Record<number, ChartMarketData>
  watchlists: WatchlistData
  opportunityFeed: OpportunityFeed
  renderAlerts?: (close: () => void) => ReactNode
  review?: {
    selectedId?: number
    onExit: () => void
    renderPanel: (close: () => void) => ReactNode
  }
  onCreatePriceAlert: (symbol: string, kind: 'price_up' | 'price_down', price: number) => void
  onUpdatePriceAlert: (id: number, price: number) => void
}

export default function ChartWorkspace(props: ChartWorkspaceProps) {
  return (
    <DrawingProvider symbol={props.symbol}>
      <WorkspaceContent {...props} />
    </DrawingProvider>
  )
}

function WorkspaceContent({
  symbol,
  onSymbolChange,
  layout,
  onLayoutAction,
  contracts: contractData,
  markets,
  watchlists,
  opportunityFeed,
  renderAlerts,
  review,
  onCreatePriceAlert,
  onUpdatePriceAlert,
}: ChartWorkspaceProps) {
  const drawingState = useDrawings()
  const contracts = contractData.items
  const visiblePanels = layout.panels.slice(0, layoutCounts[layout.layout])
  const activePanel =
    visiblePanels.find((panel) => panel.id === layout.activeId) ?? visiblePanels[0]
  const period = activePanel.period
  const replayKey = JSON.stringify([symbol, period, layout.layout, review?.selectedId])
  const [replayState, setReplayState] = useState<{
    key: string
    mode: 'off' | 'selecting' | 'active'
  }>({ key: replayKey, mode: 'off' })
  if (replayState.key !== replayKey) setReplayState({ key: replayKey, mode: 'off' })
  const replayMode = replayState.key === replayKey ? replayState.mode : 'off'
  const setReplayMode = (mode: 'off' | 'selecting' | 'active') =>
    setReplayState({ key: replayKey, mode })
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeListId, setActiveListId] = useState<number>()
  const [ordering, setOrdering] = useState(false)
  const [nameDialog, setNameDialog] = useState<{ id?: number; name: string } | null>(null)
  const [deleteList, setDeleteList] = useState<number | null>(null)
  const [lineAlertSelecting, setLineAlertSelecting] = useState(false)
  const lists = watchlists.lists
  const selectedListId = lists.some((list) => list.id === activeListId)
    ? activeListId
    : (lists.find((list) => list.symbols.includes(symbol))?.id ?? lists[0]?.id)

  function createList() {
    setNameDialog({ name: '' })
  }

  function addSymbol(value: string) {
    if (value !== symbol) setReplayMode('off')
    onSymbolChange(value)
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white text-slate-700">
      <Toolbar
        period={period}
        onPeriodChange={(value) => {
          if (value !== period) setReplayMode('off')
          onLayoutAction({ type: 'period', period: value })
        }}
        onSearch={() => setSearchOpen(true)}
        replayMode={replayMode}
        reviewId={review?.selectedId}
        onExitReview={review?.onExit}
        onReplay={() => setReplayMode(replayMode === 'selecting' ? 'off' : 'selecting')}
        enabledIndicators={activePanel.indicators}
        layout={layout.layout}
        onLayoutChange={(value) => {
          if (value !== 'single') setReplayMode('off')
          onLayoutAction({ type: 'layout', layout: value })
        }}
        onIndicatorChange={(id, enabled) => onLayoutAction({ type: 'indicator', id, enabled })}
      />
      <div className="relative flex min-h-0 flex-1">
        <DrawingToolbar
          symbol={symbol}
          disabled={replayMode !== 'off' || !drawingState.readySymbols.includes(symbol)}
        />
        {symbol ? (
          <WatchlistContextMenu
            lists={lists}
            symbol={symbol}
            onAdd={(id, value) => void watchlists.change({ type: 'add', id, symbol: value })}
            onMove={() => {}}
            onRemove={() => {}}
            onLineAlert={() => setLineAlertSelecting(true)}
          >
            <div className="isolate flex min-h-0 min-w-0 flex-1 flex-col">
              <ChartGrid
                contractName={contracts.find((item) => item.symbol === symbol)?.name}
                symbol={symbol}
                layout={layout}
                onLayoutAction={onLayoutAction}
                markets={markets}
                replayMode={replayMode}
                onReplayModeChange={setReplayMode}
                lineAlertSelecting={lineAlertSelecting}
                onLineAlertCancel={() => setLineAlertSelecting(false)}
                onCreatePriceAlert={(kind, price) => {
                  setLineAlertSelecting(false)
                  onCreatePriceAlert(symbol, kind, price)
                }}
                onUpdatePriceAlert={onUpdatePriceAlert}
              />
            </div>
          </WatchlistContextMenu>
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-3 bg-white px-6 text-center text-sm text-slate-500">
            <BarChartIcon width={28} height={28} className="text-slate-400" />
            暂无选中合约，请从自选列表选择或使用搜索合约。
          </div>
        )}
        <Sidebar
          contracts={contracts}
          symbol={symbol}
          renderReview={review?.renderPanel}
          renderAlerts={renderAlerts}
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
          saveContracts={watchlists.saveContracts}
          opportunityFeed={opportunityFeed}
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
        {symbol && drawingState.syncStatus !== 'saved' && (
          <div
            role="status"
            className="pointer-events-none absolute bottom-2 left-10 z-20 rounded-md border border-slate-200 bg-white/95 px-2 py-1 text-xs text-slate-500 shadow-sm"
          >
            {drawingState.syncStatus === 'error'
              ? (drawingState.syncMessage ?? '绘图同步失败')
              : drawingState.syncStatus === 'offline'
                ? '绘图连接已断开，正在重连'
                : drawingState.syncStatus === 'saving'
                  ? '绘图保存中…'
                  : '正在加载绘图…'}
          </div>
        )}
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
