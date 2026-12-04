import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import ChartPane from './ChartPane'
import ContractSearchDialog from './ContractSearchDialog'
import Sidebar from './Sidebar'
import type { Contract } from './Sidebar'
import Toolbar from './Toolbar'
import WatchlistContextMenu from './WatchlistContextMenu'
import { watchlistRequest } from './watchlists'
import type { Watchlist } from './watchlists'

export default function ChartWorkspace() {
  const [symbol, setSymbol] = useState('DCE.jm2701')
  const [contracts] = useState<Contract[]>([])
  const [period, setPeriod] = useState(300)
  const [watchlistOpen, setWatchlistOpen] = useState(true)
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeListId, setActiveListId] = useState<number>()
  const [error, setError] = useState('')
  const [ordering, setOrdering] = useState(false)
  const queryClient = useQueryClient()
  const listQuery = useQuery({
    queryKey: ['watchlists'],
    queryFn: () => watchlistRequest<Watchlist[]>(),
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
    const name = window.prompt('新自选列表名称')?.trim()
    if (name) void change('', 'POST', { name })
  }

  function addSymbol(value: string) {
    setSymbol(value)
  }

  function toggleWatchlist() {
    setWatchlistOpen((value) => !value)
  }

  return (
    <div className="flex-1 flex flex-col bg-[#f5f6f9] text-slate-700">
      <Toolbar period={period} onPeriodChange={setPeriod} onSearch={() => setSearchOpen(true)} />
      <div className="relative flex min-h-0 flex-1">
        <WatchlistContextMenu
          lists={lists}
          symbol={symbol}
          onAdd={(id, value) => void change(`/${id}/items`, 'POST', { symbol: value })}
          onMove={() => {}}
          onRemove={() => {}}
        >
          <div className="flex min-h-0 min-w-0 flex-1">
            <ChartPane symbol={symbol} interval={period} />
          </div>
        </WatchlistContextMenu>
        <Sidebar
          contracts={contracts}
          symbol={symbol}
          open={watchlistOpen}
          onToggle={toggleWatchlist}
          onSelect={setSymbol}
          lists={lists}
          activeListId={selectedListId}
          onListSelect={setActiveListId}
          onCreateList={createList}
          onRenameList={(id, name) => {
            if (name.trim()) void change(`/${id}`, 'PATCH', { name: name.trim() })
          }}
          onDeleteList={(id) => {
            if (window.confirm('删除这个自选列表及其合约？')) void change(`/${id}`, 'DELETE')
          }}
          onMove={(from, to, value) =>
            void change(`/${from}/move`, 'POST', { symbol: value, target_list_id: to })
          }
          onRemove={(id, value) =>
            void change(`/${id}/items/${encodeURIComponent(value)}`, 'DELETE')
          }
          ordering={ordering}
          onReorder={async (id, symbols) => {
            setOrdering(true)
            try {
              await change(`/${id}/order`, 'PUT', { symbols })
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
    </div>
  )
}
