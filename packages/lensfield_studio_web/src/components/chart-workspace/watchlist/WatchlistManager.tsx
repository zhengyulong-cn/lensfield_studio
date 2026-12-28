import { useRef, useState, type ReactNode } from 'react'
import { Button, Dialog, DropdownMenu, Tooltip } from '@radix-ui/themes'
import {
  CopyIcon,
  Cross2Icon,
  DotsHorizontalIcon,
  DragHandleDots2Icon,
  MoveIcon,
} from '@radix-ui/react-icons'
import { DragDropProvider, DragOverlay, useDraggable, useDroppable } from '@dnd-kit/react'
import type { Contract, Watchlist, WatchlistData } from '../types'
import { contractLabel } from '../watchlists'
import { moveDraftContract } from './manager-drag'

function DropList({ list, children }: { list: Watchlist; children: ReactNode }) {
  const { ref, isDropTarget } = useDroppable({ id: `list:${list.id}` })
  return (
    <ul
      ref={ref}
      data-manager-list={list.id}
      className={`min-h-14 max-h-96 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] ${isDropTarget ? 'bg-teal-50/60' : ''}`}
    >
      {children}
      {!list.symbols.length && (
        <li className="px-3 py-5 text-center text-xs text-slate-400">暂无合约，可拖到这里</li>
      )}
    </ul>
  )
}

function SortableContract({
  listId,
  symbol,
  disabled,
  children,
}: {
  listId: number
  symbol: string
  disabled: boolean
  children: ReactNode
}) {
  const id = JSON.stringify([listId, symbol])
  const { ref: dragRef, handleRef, isDragging } = useDraggable({ id, disabled })
  const { ref: dropRef } = useDroppable({ id })
  return (
    <li
      ref={(element) => {
        dragRef(element)
        dropRef(element)
      }}
      data-manager-item={id}
      className={`flex items-center gap-1 border-b border-slate-100 px-2 py-1.5 last:border-0 ${isDragging ? 'relative z-10 bg-teal-50 shadow-md' : 'bg-white'}`}
    >
      <button
        ref={handleRef}
        type="button"
        disabled={disabled}
        aria-label={`拖动 ${contractLabel(symbol)}`}
        className="grid size-7 shrink-0 touch-none cursor-grab place-items-center rounded text-slate-400 hover:bg-slate-100 active:cursor-grabbing disabled:opacity-40"
      >
        <DragHandleDots2Icon />
      </button>
      {children}
    </li>
  )
}

export default function WatchlistManager({
  lists,
  contracts,
  save,
  onClose,
}: {
  lists: Watchlist[]
  contracts: Contract[]
  save: WatchlistData['saveContracts']
  onClose: () => void
}) {
  const [original] = useState(() => lists.map((list) => ({ ...list, symbols: [...list.symbols] })))
  const [draft, setDraft] = useState(() =>
    lists.map((list) => ({ ...list, symbols: [...list.symbols] })),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const lastTarget = useRef<string | null>(null)
  const changed = draft.some(
    (list, index) => JSON.stringify(list.symbols) !== JSON.stringify(original[index].symbols),
  )

  function transfer(source: number, target: number, symbol: string, move: boolean) {
    setDraft((current) =>
      current.map((list) => {
        if (list.id === source && move)
          return { ...list, symbols: list.symbols.filter((item) => item !== symbol) }
        if (list.id === target && !list.symbols.includes(symbol))
          return { ...list, symbols: [...list.symbols, symbol] }
        return list
      }),
    )
  }

  async function submit() {
    setSaving(true)
    setError('')
    try {
      await save(original, draft)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose()
      }}
    >
      <Dialog.Content maxWidth="1050px" className="flex max-h-[85dvh] flex-col p-0!">
        <div className="shrink-0 border-b border-slate-200 px-5 py-4">
          <Dialog.Title className="mb-1!">管理自选合约</Dialog.Title>
          <Dialog.Description size="2" color="gray">
            拖动左侧手柄排序或移动合约，也可通过菜单复制。保存后生效。
          </Dialog.Description>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-slate-50/70 p-4">
          {draft.length ? (
            <DragDropProvider
              onDragStart={() => {
                lastTarget.current = null
              }}
              onDragOver={(event) => {
                const id = event.operation.target?.id
                if (typeof id === 'string') lastTarget.current = id
              }}
              onDragEnd={(event) => {
                if (event.canceled) return
                const id = event.operation.source?.id
                if (typeof id !== 'string') return
                let source: [number, string]
                try {
                  source = JSON.parse(id) as [number, string]
                } catch {
                  return
                }
                const pointer = event.nativeEvent instanceof PointerEvent ? event.nativeEvent : null
                const elements = pointer
                  ? document.elementsFromPoint(pointer.clientX, pointer.clientY)
                  : []
                const itemElement = elements.find(
                  (element) => element instanceof HTMLElement && element.dataset.managerItem,
                ) as HTMLElement | undefined
                const listElement = elements.find(
                  (element) => element instanceof HTMLElement && element.dataset.managerList,
                ) as HTMLElement | undefined
                let targetId: number | undefined
                let targetIndex: number | undefined
                if (itemElement?.dataset.managerItem) {
                  const [listId, symbol] = JSON.parse(itemElement.dataset.managerItem) as [
                    number,
                    string,
                  ]
                  const list = draft.find((entry) => entry.id === listId)
                  const index = list?.symbols.indexOf(symbol) ?? -1
                  if (index >= 0) {
                    targetId = listId
                    targetIndex =
                      index +
                      (pointer &&
                      pointer.clientY >
                        itemElement.getBoundingClientRect().top + itemElement.clientHeight / 2
                        ? 1
                        : 0)
                  }
                } else if (listElement?.dataset.managerList) {
                  targetId = Number(listElement.dataset.managerList)
                  targetIndex = draft.find((entry) => entry.id === targetId)?.symbols.length
                } else if (!pointer && lastTarget.current) {
                  const target = lastTarget.current
                  if (target.startsWith('list:')) {
                    targetId = Number(target.slice(5))
                    targetIndex = draft.find((entry) => entry.id === targetId)?.symbols.length
                  } else {
                    const [listId, symbol] = JSON.parse(target) as [number, string]
                    targetId = listId
                    targetIndex = draft
                      .find((entry) => entry.id === listId)
                      ?.symbols.indexOf(symbol)
                  }
                }
                lastTarget.current = null
                if (targetId === undefined || targetIndex === undefined || targetIndex < 0) return
                const destination = draft.find((item) => item.id === targetId)
                if (targetId !== source[0] && destination?.symbols.includes(source[1])) {
                  setError(`${destination.name}已包含 ${contractLabel(source[1])}`)
                  return
                }
                setError('')
                setDraft((current) =>
                  moveDraftContract(current, source[0], source[1], targetId!, targetIndex!),
                )
              }}
            >
              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {draft.map((list) => (
                  <section
                    key={list.id}
                    aria-label={list.name}
                    className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                  >
                    <header className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
                      <h3 className="truncate text-sm font-semibold text-slate-900">{list.name}</h3>
                      <span className="text-xs text-slate-500">{list.symbols.length} 个合约</span>
                    </header>
                    <DropList list={list}>
                      {list.symbols.map((symbol) => {
                        const label = contractLabel(symbol)
                        const name = contracts.find((item) => item.symbol === symbol)?.name
                        const targets = draft.filter((item) => item.id !== list.id)
                        return (
                          <SortableContract
                            key={symbol}
                            listId={list.id}
                            symbol={symbol}
                            disabled={saving}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm text-slate-800">
                                {name || label}
                              </span>
                              {name && (
                                <span className="block font-mono text-xs text-slate-500">
                                  {label}
                                </span>
                              )}
                            </span>
                            <DropdownMenu.Root>
                              <Tooltip content="移动或复制">
                                <DropdownMenu.Trigger>
                                  <button
                                    type="button"
                                    disabled={saving || !targets.length}
                                    aria-label={`${label} 的移动或复制操作`}
                                    className="grid size-7 cursor-pointer place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <DotsHorizontalIcon />
                                  </button>
                                </DropdownMenu.Trigger>
                              </Tooltip>
                              <DropdownMenu.Content>
                                {(['move', 'copy'] as const).map((action) => (
                                  <DropdownMenu.Sub key={action}>
                                    <DropdownMenu.SubTrigger>
                                      {action === 'move' ? <MoveIcon /> : <CopyIcon />}
                                      {action === 'move' ? '移动到' : '复制到'}
                                    </DropdownMenu.SubTrigger>
                                    <DropdownMenu.SubContent>
                                      {targets.map((target) => (
                                        <DropdownMenu.Item
                                          key={target.id}
                                          disabled={target.symbols.includes(symbol)}
                                          onSelect={() =>
                                            transfer(list.id, target.id, symbol, action === 'move')
                                          }
                                        >
                                          {target.name}
                                          {target.symbols.includes(symbol) ? '（已存在）' : ''}
                                        </DropdownMenu.Item>
                                      ))}
                                    </DropdownMenu.SubContent>
                                  </DropdownMenu.Sub>
                                ))}
                              </DropdownMenu.Content>
                            </DropdownMenu.Root>
                            <Tooltip content="移除合约">
                              <button
                                type="button"
                                disabled={saving}
                                aria-label={`从${list.name}移除${label}`}
                                onClick={() =>
                                  setDraft((current) =>
                                    current.map((item) =>
                                      item.id === list.id
                                        ? {
                                            ...item,
                                            symbols: item.symbols.filter((code) => code !== symbol),
                                          }
                                        : item,
                                    ),
                                  )
                                }
                                className="grid size-7 cursor-pointer place-items-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                              >
                                <Cross2Icon />
                              </button>
                            </Tooltip>
                          </SortableContract>
                        )
                      })}
                    </DropList>
                  </section>
                ))}
              </div>
              <DragOverlay dropAnimation={null} className="pointer-events-none">
                {(source) => {
                  try {
                    const [, symbol] = JSON.parse(String(source.id)) as [number, string]
                    const name = contracts.find((item) => item.symbol === symbol)?.name
                    return (
                      <div className="rounded-md border border-teal-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-lg">
                        {name || contractLabel(symbol)}
                      </div>
                    )
                  } catch {
                    return null
                  }
                }}
              </DragOverlay>
            </DragDropProvider>
          ) : (
            <p className="py-12 text-center text-sm text-slate-500">暂无自选列表</p>
          )}
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          {error && (
            <p role="alert" className="mr-auto text-xs text-red-700">
              {error}
            </p>
          )}
          <Button type="button" color="gray" variant="soft" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button
            type="button"
            color="teal"
            disabled={!changed}
            loading={saving}
            onClick={() => void submit()}
          >
            保存
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  )
}
