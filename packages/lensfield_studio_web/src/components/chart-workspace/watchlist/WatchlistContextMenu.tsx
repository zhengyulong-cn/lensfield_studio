import * as ContextMenu from '@radix-ui/react-context-menu'
import type { ReactNode } from 'react'
import type { Watchlist } from '../watchlists'
import { contractLabel } from '../watchlists'

type Props = {
  children: ReactNode
  lists: Watchlist[]
  currentListId?: number
  symbol: string
  onAdd: (id: number, symbol: string) => void
  onMove: (from: number, to: number, symbol: string) => void
  onRemove: (id: number, symbol: string) => void
  onLineAlert?: () => void
}

export default function WatchlistContextMenu({
  children,
  lists,
  currentListId,
  symbol,
  onAdd,
  onMove,
  onRemove,
  onLineAlert,
}: Props) {
  const targets =
    currentListId === undefined ? lists : lists.filter((list) => list.id !== currentListId)
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="watchlist-menu" collisionPadding={8}>
          <ContextMenu.Label className="watchlist-menu-label">
            {contractLabel(symbol)}
          </ContextMenu.Label>
          <ContextMenu.Sub>
            <ContextMenu.SubTrigger className="watchlist-menu-item" disabled={targets.length === 0}>
              {currentListId === undefined ? '加入自选列表' : '移动到其他列表'} <span>›</span>
            </ContextMenu.SubTrigger>
            <ContextMenu.Portal>
              <ContextMenu.SubContent
                className="watchlist-menu"
                sideOffset={4}
                collisionPadding={8}
              >
                {targets.map((list) => (
                  <ContextMenu.Item
                    key={list.id}
                    className="watchlist-menu-item"
                    disabled={currentListId === undefined && list.symbols.includes(symbol)}
                    onSelect={() =>
                      currentListId === undefined
                        ? onAdd(list.id, symbol)
                        : onMove(currentListId, list.id, symbol)
                    }
                  >
                    {list.name}
                    {list.symbols.includes(symbol) ? '（已存在）' : ''}
                  </ContextMenu.Item>
                ))}
              </ContextMenu.SubContent>
            </ContextMenu.Portal>
          </ContextMenu.Sub>
          {currentListId !== undefined && (
            <ContextMenu.Item
              className="watchlist-menu-item watchlist-menu-danger"
              onSelect={() => onRemove(currentListId, symbol)}
            >
              从此列表移除
            </ContextMenu.Item>
          )}
          {onLineAlert && (
            <ContextMenu.Item className="watchlist-menu-item" onSelect={onLineAlert}>
              画线预警
            </ContextMenu.Item>
          )}
          {targets.length === 0 && (
            <ContextMenu.Label className="watchlist-menu-label">
              {currentListId === undefined ? '请先创建列表' : '没有其他列表'}
            </ContextMenu.Label>
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  )
}
