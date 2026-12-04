export type Contract = { symbol: string; name: string }
import { useState } from 'react'
import { Select } from '@radix-ui/themes'
import type { Watchlist } from './watchlists'
import WatchlistContextMenu from './WatchlistContextMenu'

export type WatchlistPanelProps = {
  contracts: Contract[]
  symbol: string
  onClose: () => void
  onSelect: (symbol: string) => void
  lists: Watchlist[]
  activeListId?: number
  onListSelect: (id: number) => void
  onCreateList: () => void
  onRenameList: (id: number, name: string) => void
  onDeleteList: (id: number) => void
  onMove: (from: number, to: number, symbol: string) => void
  onRemove: (id: number, symbol: string) => void
  onReorder: (id: number, symbols: string[]) => void
  ordering: boolean
}

export default function WatchlistPanel({
  contracts,
  symbol,
  onClose,
  onSelect,
  lists,
  activeListId,
  onListSelect,
  onCreateList,
  onRenameList,
  onDeleteList,
  onMove,
  onRemove,
  onReorder,
  ordering,
}: WatchlistPanelProps) {
  const [dragged, setDragged] = useState<string | null>(null)
  const activeList = lists.find((list) => list.id === activeListId)
  function move(source: string, target: string) {
    if (!activeList || ordering || source === target) return
    const symbols = [...activeList.symbols]
    const from = symbols.indexOf(source)
    const to = symbols.indexOf(target)
    if (from < 0 || to < 0) return
    symbols.splice(to, 0, ...symbols.splice(from, 1))
    onReorder(activeList.id, symbols)
  }
  return (
    <aside
      aria-label="合约列表"
      className="absolute inset-y-0 right-11 z-10 flex min-h-0 w-[min(18rem,calc(100%-2.75rem))] flex-col border-l border-slate-200 bg-white shadow-lg shadow-slate-900/5 md:static md:w-72 md:shrink-0 md:shadow-none"
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 text-sm text-slate-500">
        <div className="flex min-w-0 items-center gap-2">
          <Select.Root
            value={activeListId === undefined ? undefined : String(activeListId)}
            onValueChange={(value) => onListSelect(Number(value))}
            disabled={lists.length === 0}
          >
            <Select.Trigger aria-label="选择自选列表" placeholder="暂无列表" className="max-w-36" />
            <Select.Content>
              {lists.map((list) => (
                <Select.Item key={list.id} value={String(list.id)}>
                  {list.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <span
            aria-label={`合约数量：${activeList?.symbols.length ?? 0}`}
            className="text-xs text-slate-400"
          >
            {activeList?.symbols.length ?? 0}
          </span>
          <button
            type="button"
            onClick={onCreateList}
            className="text-lg text-slate-400 hover:text-indigo-600"
            aria-label="新建自选列表"
          >
            +
          </button>
          <button
            type="button"
            disabled={!activeList}
            onClick={() => activeList && onRenameList(activeList.id, activeList.name)}
            className="text-slate-400 hover:text-indigo-600 disabled:opacity-30"
            aria-label="重命名自选列表"
          >
            ✎
          </button>
          <button
            type="button"
            disabled={!activeList}
            onClick={() => activeList && onDeleteList(activeList.id)}
            className="text-slate-400 hover:text-red-600 disabled:opacity-30"
            aria-label="删除自选列表"
          >
            ×
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-lg text-slate-400 hover:bg-slate-100"
          aria-label="关闭合约列表"
        >
          ×
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {(activeList?.symbols ?? []).map((code, index, symbols) => {
          const item = contracts.find((contract) => contract.symbol === code) ?? {
            symbol: code,
            name: code,
          }
          return (
            <WatchlistContextMenu
              key={code}
              lists={lists}
              currentListId={activeListId}
              symbol={code}
              onAdd={() => {}}
              onMove={onMove}
              onRemove={onRemove}
            >
              <div
                onDragOver={(event) => {
                  if (dragged) event.preventDefault()
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  if (dragged) move(dragged, code)
                  setDragged(null)
                }}
                className={`flex items-center border-l-2 ${symbol === code ? 'border-indigo-500 bg-indigo-50' : 'border-transparent hover:bg-slate-50'} ${dragged === code ? 'opacity-40' : ''}`}
              >
                <span
                  draggable={!ordering}
                  onDragStart={(event) => {
                    setDragged(code)
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', code)
                  }}
                  onDragEnd={() => setDragged(null)}
                  title="拖动调整顺序"
                  aria-hidden="true"
                  className="cursor-grab px-2 py-3 text-slate-400 active:cursor-grabbing"
                >
                  ⋮⋮
                </span>
                <button
                  type="button"
                  onClick={() => onSelect(item.symbol)}
                  aria-current={symbol === item.symbol ? 'true' : undefined}
                  className="min-w-0 flex-1 py-3 text-left text-sm text-slate-700"
                >
                  <span>{item.name}</span>
                  {item.name !== item.symbol && (
                    <span className="ml-2 text-xs text-slate-500">{item.symbol}</span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={ordering || index === 0}
                  onClick={() => move(code, symbols[index - 1])}
                  aria-label={`上移 ${code}`}
                  className="px-1 text-slate-400 hover:text-indigo-600 disabled:opacity-25"
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={ordering || index === symbols.length - 1}
                  onClick={() => move(code, symbols[index + 1])}
                  aria-label={`下移 ${code}`}
                  className="px-1 pr-3 text-slate-400 hover:text-indigo-600 disabled:opacity-25"
                >
                  ↓
                </button>
              </div>
            </WatchlistContextMenu>
          )
        })}
      </div>
    </aside>
  )
}
