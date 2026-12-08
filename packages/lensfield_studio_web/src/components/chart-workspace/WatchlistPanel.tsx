import { DragDropProvider } from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'
import { Select } from '@radix-ui/themes'
import { useEffect, useRef, useState } from 'react'
import type { Watchlist } from './watchlists'
import { contractRef, contractLabel } from './watchlists'
import WatchlistContextMenu from './WatchlistContextMenu'

export type Contract = { symbol: string; name: string }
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
  onReorder: (id: number, symbol: string, targetIndex: number) => void
  ordering: boolean
}
type Quote = { price: number; preClose: number | null; time?: string }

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
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})
  const lastDropTarget = useRef<string | null>(null)
  const activeList = lists.find((list) => list.id === activeListId)
  const symbols = activeList?.symbols ?? []
  const symbolsKey = JSON.stringify(symbols)

  useEffect(() => {
    const codes: string[] = JSON.parse(symbolsKey)
    const sockets = new Map<string, WebSocket>()
    const timers = new Map<string, ReturnType<typeof setTimeout>>()
    let stopped = false
    setQuotes({})
    function connect(code: string) {
      if (stopped) return
      const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const socket = new WebSocket(
        `${scheme}//${location.host}/api/v1/futures/stream?${new URLSearchParams({ ...contractRef(code), interval_seconds: '300' })}`,
      )
      sockets.set(code, socket)
      socket.onopen = () => {
        if (stopped) socket.close()
      }
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          if (
            (data.type !== 'tick' && data.type !== 'quote') ||
            typeof data.last_price !== 'number' ||
            !Number.isFinite(data.last_price)
          )
            return
          const preClose =
            typeof data.pre_close === 'number' &&
            Number.isFinite(data.pre_close) &&
            data.pre_close > 0
              ? data.pre_close
              : null
          setQuotes((current) => ({
            ...current,
            [code]: { price: data.last_price, preClose, time: data.time },
          }))
        } catch {
          return
        }
      }
      socket.onclose = () => {
        if (!stopped)
          timers.set(
            code,
            setTimeout(() => {
              timers.delete(code)
              connect(code)
            }, 3000),
          )
      }
    }
    codes.forEach(connect)
    return () => {
      stopped = true
      timers.forEach(clearTimeout)
      sockets.forEach((socket) => {
        if (socket.readyState === WebSocket.OPEN) socket.close()
      })
    }
  }, [symbolsKey])

  function reorder(source: string, target: string) {
    if (!activeList || ordering || source === target) return
    const next = [...activeList.symbols]
    const from = next.indexOf(source)
    const to = next.indexOf(target)
    if (from < 0 || to < 0 || from === to) return
    next.splice(to, 0, ...next.splice(from, 1))
    onReorder(activeList.id, source, to)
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
          <span className="text-xs text-slate-400" aria-label={`合约数量：${symbols.length}`}>
            {symbols.length}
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
      <DragDropProvider
        onDragStart={() => {
          lastDropTarget.current = null
        }}
        onDragOver={(event) => {
          const target = event.operation.target?.id
          if (typeof target === 'string') lastDropTarget.current = target
        }}
        onDragEnd={(event) => {
          if (event.canceled) return
          const source = event.operation.source?.id
          const pointerEvent = event.nativeEvent instanceof PointerEvent ? event.nativeEvent : null
          const elementTarget = pointerEvent
            ? document
                .elementsFromPoint(pointerEvent.clientX, pointerEvent.clientY)
                .find(
                  (element) => element instanceof HTMLElement && element.dataset.watchlistSymbol,
                )
                ?.getAttribute('data-watchlist-symbol')
            : null
          const target = elementTarget ?? lastDropTarget.current ?? event.operation.target?.id
          if (typeof source === 'string' && typeof target === 'string') {
            reorder(source, target)
          }
          lastDropTarget.current = null
        }}
      >
        <div className="relative z-0 min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain py-1 [scrollbar-gutter:stable]">
          {symbols.map((code, index) => {
            const contractCode = contractLabel(code)
            const item = contracts.find((contract) => contract.symbol === code) ?? {
              symbol: code,
              name: contractCode,
            }
            return (
              <SortableWatchlistItem
                key={code}
                code={code}
                index={index}
                symbol={symbol}
                item={item}
                symbols={symbols}
                quotes={quotes}
                ordering={ordering}
                lists={lists}
                activeListId={activeListId}
                onSelect={onSelect}
                onMove={onMove}
                onRemove={onRemove}
              />
            )
          })}
          {!symbols.length && (
            <p className="px-4 py-6 text-center text-sm text-slate-400">当前列表暂无合约</p>
          )}
        </div>
      </DragDropProvider>
    </aside>
  )
}

type SortableItemProps = {
  code: string
  index: number
  symbol: string
  item: Contract
  symbols: string[]
  quotes: Record<string, Quote>
  ordering: boolean
  lists: Watchlist[]
  activeListId?: number
  onSelect: (symbol: string) => void
  onMove: (from: number, to: number, symbol: string) => void
  onRemove: (id: number, symbol: string) => void
}
function SortableWatchlistItem({
  code,
  index,
  symbol,
  item,
  quotes,
  ordering,
  lists,
  activeListId,
  onSelect,
  onMove,
  onRemove,
}: SortableItemProps) {
  const { ref, sourceRef, targetRef, handleRef, isDragging } = useSortable({
    id: code,
    index,
    group: 'watchlist',
    disabled: ordering,
  })
  const contractCode = contractLabel(code)
  const quote = quotes[code]
  const change = quote?.preClose ? ((quote.price - quote.preClose) / quote.preClose) * 100 : null
  const quoteColor =
    change === null || change === 0
      ? 'text-slate-600'
      : change > 0
        ? 'text-red-600'
        : 'text-green-700'
  function setSortableElement(element: Element | null) {
    ref(element)
    sourceRef(element)
  }
  return (
    <WatchlistContextMenu
      lists={lists}
      currentListId={activeListId}
      symbol={code}
      onAdd={() => {}}
      onMove={onMove}
      onRemove={onRemove}
    >
      <div ref={targetRef} data-watchlist-symbol={code} className="min-w-0">
        <div
          ref={setSortableElement}
          className={`flex items-center border-l-2 transition-[transform,box-shadow,opacity] duration-150 ${symbol === code ? 'border-indigo-500 bg-indigo-50' : 'border-transparent hover:bg-slate-50'} ${isDragging ? 'z-10 scale-[1.01] bg-white opacity-80 shadow-md' : ''}`}
        >
          <button
            ref={handleRef}
            type="button"
            disabled={ordering}
            aria-label={`拖动 ${code}`}
            className="touch-pan-y cursor-grab px-3 py-3 text-slate-400 active:cursor-grabbing disabled:cursor-not-allowed"
          >
            ⠿
          </button>
          <button
            type="button"
            onClick={() => onSelect(item.symbol)}
            aria-current={symbol === item.symbol ? 'true' : undefined}
            className="min-w-0 flex-1 py-1 text-left text-sm text-slate-700"
          >
            <span className="flex items-center justify-between gap-2 px-1">
              <span className="min-w-0">
                <span className="block truncate font-medium">{item.name}</span>
                <span className="mt-0.5 block truncate text-xs text-slate-400">{contractCode}</span>
              </span>
              <span
                className={`shrink-0 text-right tabular-nums ${quoteColor}`}
                title={
                  quote?.time
                    ? `行情时间：${new Date(quote.time).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`
                    : '暂无行情'
                }
              >
                <span className="block font-medium">{quote ? quote.price.toFixed(2) : '—'}</span>
                <span className="mt-0.5 block text-xs">
                  {change === null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`}
                </span>
              </span>
            </span>
          </button>
        </div>
      </div>
    </WatchlistContextMenu>
  )
}
