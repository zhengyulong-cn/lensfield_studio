import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BellIcon, Cross2Icon } from '@radix-ui/react-icons'
import { IconButton } from '@radix-ui/themes'
import { contractKey } from '../../components/chart-workspace/watchlists'
import { positionsQuery } from './api'
import { enableSounds, playAlert } from './sound'
import { watch, type Notify } from './watch'
import type { Position } from './model'

type Notice = { symbol: string; title: string; reasons: string[] }

function WatchContract({
  symbol,
  positions,
  notify,
}: {
  symbol: string
  positions: Position[]
  notify: Notify
}) {
  const client = useQueryClient()
  const monitor = useRef<ReturnType<typeof watch> | null>(null)
  useEffect(() => {
    const subscription = watch(symbol, client, notify)
    monitor.current = subscription
    return () => {
      monitor.current = null
      subscription.dispose()
    }
  }, [symbol, client, notify])
  useEffect(() => {
    monitor.current?.configure(positions)
  }, [positions, symbol, client, notify])
  return null
}

function Popup({ notice, dismiss }: { notice: Notice; dismiss: (symbol: string) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => dismiss(notice.symbol), 12000)
    return () => clearTimeout(timer)
  }, [notice, dismiss])
  return (
    <div
      role="alert"
      className="pointer-events-auto rounded-xl border border-amber-200 bg-white p-3.5 shadow-lg"
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <BellIcon className="text-amber-600" />
        {notice.title}
        <IconButton
          aria-label="关闭提醒"
          className="ml-auto!"
          variant="ghost"
          color="gray"
          onClick={() => dismiss(notice.symbol)}
        >
          <Cross2Icon />
        </IconButton>
      </div>
      {notice.reasons.map((reason) => (
        <p key={reason} className="mt-1.5 text-xs leading-5 text-slate-600">
          {reason}
        </p>
      ))}
    </div>
  )
}

// Query structural sharing keeps other contracts connected when a position changes.
function groupOpen(positions: Position[]) {
  const grouped: Record<string, Position[]> = {}
  for (const position of positions) {
    if (position.closed_at) continue
    const key = contractKey(position)
    grouped[key] ??= []
    grouped[key].push(position)
  }
  return grouped
}

export default function PositionMonitor() {
  const { data } = useQuery({
    ...positionsQuery,
    select: groupOpen,
    refetchInterval: 30000,
    refetchIntervalInBackground: true,
  })
  const [notices, setNotices] = useState<Notice[]>([])
  useEffect(enableSounds, [])
  const dismiss = useCallback(
    (symbol: string) => setNotices((old) => old.filter((n) => n.symbol !== symbol)),
    [],
  )
  const notify = useCallback<Notify>((position, reason, error) => {
    if (position.popup || error) {
      const symbol = contractKey(position)
      const line = (position.direction === 'long' ? '多' : '空') + position.lots + ' 手 · ' + reason
      setNotices((old) => {
        const reasons = old.find((n) => n.symbol === symbol)?.reasons ?? []
        return [
          ...old.filter((n) => n.symbol !== symbol),
          {
            symbol,
            title: position.contract + ' · 持仓提醒',
            reasons: [...new Set([...reasons, line])],
          },
        ]
      })
    }
    if (position.sound) playAlert()
  }, [])
  return (
    <>
      {Object.entries(data ?? {}).map(([symbol, positions]) => (
        <WatchContract key={symbol} symbol={symbol} positions={positions} notify={notify} />
      ))}
      {notices.length > 0 && (
        <div className="pointer-events-none fixed right-3 bottom-3 z-100 flex max-h-[85dvh] w-[min(360px,calc(100vw-1.5rem))] flex-col gap-2 overflow-auto p-2">
          {notices.map((notice) => (
            <Popup key={notice.symbol} notice={notice} dismiss={dismiss} />
          ))}
        </div>
      )}
    </>
  )
}
