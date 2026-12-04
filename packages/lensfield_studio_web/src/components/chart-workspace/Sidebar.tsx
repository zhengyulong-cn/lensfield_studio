export type Contract = { symbol: string; name: string }
import { useState } from 'react'
import type { Watchlist } from './watchlists'
import WatchlistContextMenu from './WatchlistContextMenu'

type Props = {
  contracts: Contract[]
  symbol: string
  open: boolean
  onToggle: () => void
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

export default function Sidebar({
  contracts,
  symbol,
  open,
  onToggle,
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
}: Props) {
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
    <>
      {open && (
        <aside
          aria-label="合约列表"
          className="absolute inset-y-0 right-11 z-10 flex w-[min(18rem,calc(100%-2.75rem))] flex-col border-l border-slate-200 bg-white shadow-lg shadow-slate-900/5 md:static md:w-72 md:shrink-0 md:shadow-none"
        >
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 px-4">
            <div className="flex items-center gap-2">
              <h2 className="border-b-2 border-indigo-600 py-3 text-sm font-semibold text-slate-900">
                {activeList?.name ?? '自选合约'}
              </h2>
              <button
                type="button"
                onClick={onCreateList}
                className="text-lg text-slate-400 hover:text-indigo-600"
                aria-label="新建自选列表"
              >
                +
              </button>
            </div>
            <button
              type="button"
              onClick={onToggle}
              className="rounded px-2 py-1 text-lg text-slate-400 hover:bg-slate-100"
              aria-label="关闭合约列表"
            >
              ×
            </button>
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span className="flex items-center gap-2">
              <select
                aria-label="选择自选列表"
                value={activeListId ?? ''}
                onChange={(event) => onListSelect(Number(event.target.value))}
                className="max-w-36 bg-transparent font-medium text-slate-700 outline-none"
              >
                {lists.length === 0 && <option value="">暂无列表</option>}
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!activeList}
                onClick={() =>
                  activeList &&
                  onRenameList(
                    activeList.id,
                    window.prompt('新的列表名称', activeList.name) ?? activeList.name,
                  )
                }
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
            </span>
            <span>{activeList?.symbols.length ?? contracts.length}</span>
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
      )}
      <aside
        aria-label="侧边工具栏"
        className="z-10 w-11 shrink-0 border-l border-slate-200 bg-[#f8f9fb]"
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label="自选合约"
          className={`mt-1 flex w-full flex-col items-center gap-1 border-l-2 py-2 text-[10px] ${open ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-transparent text-slate-500 hover:bg-slate-100'}`}
        >
          <span aria-hidden="true" className="text-lg leading-none">
            ☆
          </span>
          自选
        </button>
      </aside>
    </>
  )
}
