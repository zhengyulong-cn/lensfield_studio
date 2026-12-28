import {
  Cross2Icon,
  DragHandleDots2Icon,
  Pencil1Icon,
  MixerHorizontalIcon,
  PlusIcon,
  StarIcon,
  TrashIcon,
} from '@radix-ui/react-icons'
import { IconAction } from '../controls'
import { DragDropProvider } from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'
import { Select } from '@radix-ui/themes'
import { useEffect, useRef, useState } from 'react'
import type { Watchlist } from '../watchlists'
import { contractLabel } from '../watchlists'
import type { Contract, Quote, WatchlistData } from '../types'
import WatchlistContextMenu from './WatchlistContextMenu'
import WatchlistManager from './WatchlistManager'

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
  subscribeQuotes: WatchlistData['subscribeQuotes']
  saveContracts: WatchlistData['saveContracts']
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
  subscribeQuotes,
  saveContracts,
}: WatchlistPanelProps) {
  const [managing, setManaging] = useState(false)
  const [quoteState, setQuoteState] = useState<{ key: string; quotes: Record<string, Quote> }>({
    key: '',
    quotes: {},
  })
  const lastDropTarget = useRef<string | null>(null)
  const activeList = lists.find((list) => list.id === activeListId)
  const symbols = activeList?.symbols ?? []
  const symbolsKey = JSON.stringify(symbols)

  const quotes = quoteState.key === symbolsKey ? quoteState.quotes : {}
  useEffect(() => {
    const codes: string[] = JSON.parse(symbolsKey)
    return subscribeQuotes(codes, (code, quote) => {
      setQuoteState((current) => ({
        key: symbolsKey,
        quotes: { ...(current.key === symbolsKey ? current.quotes : {}), [code]: quote },
      }))
    })
  }, [symbolsKey, subscribeQuotes])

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
    <div className="flex min-h-0 min-w-0 flex-col overflow-hidden">
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-slate-200 px-2">
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <Select.Root
            value={activeListId === undefined ? undefined : String(activeListId)}
            onValueChange={(value) => onListSelect(Number(value))}
            disabled={lists.length === 0}
          >
            <Select.Trigger
              aria-label="选择自选列表"
              placeholder="暂无列表"
              variant="ghost"
              className="mx-0! min-w-0! max-w-32! cursor-pointer! font-semibold! text-slate-900!"
            />
            <Select.Content color="teal">
              {lists.map((list) => (
                <Select.Item key={list.id} value={String(list.id)}>
                  {list.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <span
            className="rounded bg-slate-100 px-1.5 text-[11px] leading-5 text-slate-600 tabular-nums"
            aria-label={`合约数量：${symbols.length}`}
          >
            {symbols.length}
          </span>
        </div>
        <div className="flex items-center">
          <IconAction label="管理自选合约" onClick={() => setManaging(true)}>
            <MixerHorizontalIcon />
          </IconAction>
          <IconAction label="新建自选列表" onClick={onCreateList}>
            <PlusIcon />
          </IconAction>
          <IconAction
            label="重命名自选列表"
            disabled={!activeList}
            onClick={() => activeList && onRenameList(activeList.id, activeList.name)}
          >
            <Pencil1Icon />
          </IconAction>
          <IconAction
            label="删除自选列表"
            danger
            disabled={!activeList}
            onClick={() => activeList && onDeleteList(activeList.id)}
          >
            <TrashIcon />
          </IconAction>
          <span className="mx-1 h-4 w-px bg-slate-200" />
          <IconAction label="关闭合约列表" onClick={onClose}>
            <Cross2Icon />
          </IconAction>
        </div>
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
        <div className="relative z-0 min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin]">
          <div className="sticky top-0 z-10 grid grid-cols-[1fr_4.75rem_4.25rem] items-center border-b border-slate-100 bg-slate-50 py-1.5 pr-2.5 pl-7 text-right text-[11px] text-slate-500">
            <span className="text-left">合约</span>
            <span>最新价</span>
            <span>涨跌幅</span>
          </div>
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
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-slate-500">
              <StarIcon width={22} height={22} className="text-slate-400" />
              {activeList ? '当前列表暂无合约' : '暂无自选列表'}
              <p className="text-xs">
                {activeList ? '右键点击图表可将合约加入自选' : '点击上方加号新建自选列表'}
              </p>
            </div>
          )}
        </div>
      </DragDropProvider>
      {managing && (
        <WatchlistManager
          lists={lists}
          contracts={contracts}
          save={saveContracts}
          onClose={() => setManaging(false)}
        />
      )}
    </div>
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
          className={`group flex items-center border-b border-l-2 border-b-slate-100 motion-safe:transition-[transform,opacity] motion-safe:duration-150 ${symbol === code ? 'border-l-teal-600 bg-teal-50' : 'border-l-transparent hover:bg-slate-50'} ${isDragging ? 'z-10 bg-white! shadow-md ring-1 ring-teal-600/30' : ''}`}
        >
          <button
            ref={handleRef}
            type="button"
            disabled={ordering}
            aria-label={`拖动 ${contractCode}`}
            className="flex h-11 w-[26px] shrink-0 touch-pan-y cursor-grab items-center justify-center text-slate-300 group-hover:text-slate-500 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-600 active:cursor-grabbing disabled:cursor-not-allowed"
          >
            <DragHandleDots2Icon />
          </button>
          <button
            type="button"
            onClick={() => onSelect(item.symbol)}
            aria-current={symbol === item.symbol ? 'true' : undefined}
            className="grid min-w-0 flex-1 cursor-pointer grid-cols-[1fr_4.75rem_4.25rem] items-center py-1.5 pr-2.5 text-left text-[13px]! text-slate-800 tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-600 aria-current:text-teal-900"
          >
            <span className="min-w-0">
              <span className="block truncate font-medium leading-5" title={item.name}>
                {item.name}
              </span>
              <span className="block truncate font-mono text-[11px] leading-4 text-slate-500">
                {contractCode}
              </span>
            </span>
            <span
              className={`col-span-2 grid grid-cols-subgrid items-center text-right ${quoteColor}`}
              title={
                quote?.time
                  ? `行情时间：${new Date(quote.time).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`
                  : '暂无行情'
              }
            >
              <span className="font-medium">{quote ? quote.price.toFixed(2) : '—'}</span>
              <span className="text-xs">
                {change === null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`}
              </span>
            </span>
          </button>
        </div>
      </div>
    </WatchlistContextMenu>
  )
}
