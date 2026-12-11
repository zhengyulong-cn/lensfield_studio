import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import ConfirmDialog from '../ConfirmDialog'
import ChartPane from './ChartPane'
import ContractSearchDialog from './ContractSearchDialog'
import Sidebar from './Sidebar'
import type { Contract } from './Sidebar'
import Toolbar from './Toolbar'
import WatchlistContextMenu from './WatchlistContextMenu'
import WatchlistNameDialog from './WatchlistNameDialog'
import SignalScannerDialog from './SignalScannerDialog'
import { watchlistRequest, contractKey, contractRef, decodeWatchlists } from './watchlists'

export default function ChartWorkspace() {
  const [symbol, setSymbol] = useState(contractKey({ exchange: 'DCE', contract: 'jm2701' }))
  const contractsQuery = useQuery({
    queryKey: ['futures-contracts', 'workspace'],
    queryFn: async ({ signal }): Promise<Contract[]> => {
      const response = await fetch('/api/v1/futures/contracts', { signal })
      if (!response.ok) throw new Error('获取合约列表失败')
      const rows = (await response.json()) as {
        exchange: string
        contract: string
        contractName: string
      }[]
      return rows.map((row) => ({ symbol: contractKey(row), name: row.contractName }))
    },
    staleTime: 5 * 60 * 1000,
  })
  const contracts = contractsQuery.data ?? []
  const [period, setPeriod] = useState(300)
  const [replayMode, setReplayMode] = useState<'off' | 'selecting' | 'active'>('off')
  const [enabledIndicators, setEnabledIndicators] = useState<string[]>([])
  const [watchlistOpen, setWatchlistOpen] = useState(true)
  const [searchOpen, setSearchOpen] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [activeListId, setActiveListId] = useState<number>()
  const [error, setError] = useState('')
  const [ordering, setOrdering] = useState(false)
  const [nameDialog, setNameDialog] = useState<{ id?: number; name: string } | null>(null)
  const [deleteList, setDeleteList] = useState<number | null>(null)
  const queryClient = useQueryClient()
  const listQuery = useQuery({
    queryKey: ['watchlists'],
    queryFn: async () => decodeWatchlists(await watchlistRequest()),
  })
  const lists = listQuery.data ?? []
  const selectedListId = lists.some((list) => list.id === activeListId)
    ? activeListId
    : lists[0]?.id

  async function change(path: string, method: string, body?: object) {
    setError('')
    try {
      await watchlistRequest(path, { method, body: body ? JSON.stringify(body) : undefined })
      await queryClient.invalidateQueries({ queryKey: ['watchlists'] })
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败')
      await queryClient.invalidateQueries({ queryKey: ['watchlists'] })
    }
  }

  function createList() {
    setNameDialog({ name: '' })
  }

  function addSymbol(value: string) {
    if (value !== symbol) setReplayMode('off')
    setSymbol(value)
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
          setPeriod(value)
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
          onAdd={(id, value) => void change(`/${id}/items`, 'POST', contractRef(value))}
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
            void change(`/${from}/move`, 'POST', { ...contractRef(value), target_list_id: to })
          }
          onRemove={(id, value) =>
            void change(
              `/${id}/items/${encodeURIComponent(contractRef(value).exchange)}/${encodeURIComponent(contractRef(value).contract)}`,
              'DELETE',
            )
          }
          ordering={ordering}
          onReorder={async (id, movedSymbol, targetIndex) => {
            setOrdering(true)
            try {
              await change(`/${id}/move`, 'POST', {
                ...contractRef(movedSymbol),
                target_index: targetIndex,
              })
            } finally {
              setOrdering(false)
            }
          }}
        />
      </div>
      {(error || listQuery.isError) && (
        <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-700">
          {error || '自选列表加载失败，请检查后端连接。'}
        </p>
      )}
      <ContractSearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={addSymbol}
        contracts={contracts}
        symbol={symbol}
      />
      <SignalScannerDialog
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        lists={lists}
        initialListId={selectedListId}
      />
      {nameDialog && (
        <WatchlistNameDialog
          initialName={nameDialog.name}
          editing={nameDialog.id !== undefined}
          onClose={() => setNameDialog(null)}
          onSave={(name) => {
            void change(
              nameDialog.id === undefined ? '' : `/${nameDialog.id}`,
              nameDialog.id === undefined ? 'POST' : 'PATCH',
              { name },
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
          if (deleteList !== null) void change(`/${deleteList}`, 'DELETE')
          setDeleteList(null)
        }}
      />
    </div>
  )
}
