import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { BellIcon, Cross2Icon } from '@radix-ui/react-icons'
import { IconButton } from '@radix-ui/themes'
import { canReconnect } from '../auth/session'
import { logsKey, rulesKey, source, stamp, type AlertLog } from './model'
import { playAlert, releaseAudio, unlockAudio } from './sound'

export default function AlertNotifications() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [alerts, setAlerts] = useState<AlertLog[]>([])
  useEffect(() => {
    let socket: WebSocket | undefined
    let retry: ReturnType<typeof setTimeout>
    let stopped = false
    let cursor: number | undefined
    function connect() {
      const url = new URL('/api/v1/alerts/stream', location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      if (cursor !== undefined) url.searchParams.set('after', String(cursor))
      const current = new WebSocket(url)
      socket = current
      current.onmessage = (event) => {
        if (stopped) return
        const message: AlertLog | { cursor: number } = JSON.parse(event.data)
        if ('cursor' in message) {
          cursor = message.cursor
          return
        }
        if (cursor !== undefined && message.id <= cursor) return
        cursor = message.id
        setAlerts((items) => [message, ...items])
        void client.invalidateQueries({ queryKey: logsKey })
        void client.invalidateQueries({ queryKey: rulesKey })
        playAlert()
      }
      current.onclose = async () => {
        if (stopped) return
        if ((await canReconnect()) && !stopped) retry = setTimeout(connect, 2500)
      }
    }
    window.addEventListener('pointerdown', unlockAudio)
    window.addEventListener('keydown', unlockAudio)
    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      socket?.close()
      window.removeEventListener('pointerdown', unlockAudio)
      window.removeEventListener('keydown', unlockAudio)
      releaseAudio()
    }
  }, [client])
  if (!alerts.length) return null
  return (
    <div
      aria-label="预警通知"
      className="fixed right-3 bottom-3 z-1000 flex max-h-[80dvh] w-[min(22rem,calc(100vw-1.5rem))] flex-col gap-2 overflow-auto overscroll-contain p-1"
    >
      {alerts.map((alert) => (
        <article
          role="alert"
          key={alert.id}
          className="shrink-0 rounded-xl border border-amber-200 bg-white p-3 text-sm text-slate-900 shadow-lg shadow-slate-900/10"
        >
          <div className="flex items-center gap-2">
            <BellIcon className="text-amber-600" />
            <button
              type="button"
              className="truncate text-left font-semibold text-slate-900 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-teal-600 cursor-pointer"
              title="跳转到合约图表"
              onClick={() =>
                navigate(
                  '/charts?' +
                    new URLSearchParams({
                      exchange: alert.exchange,
                      contract: alert.contract,
                    }).toString(),
                )
              }
            >
              {alert.exchange}.{alert.contract}
            </button>
            <span className="text-xs text-slate-500">
              {source(alert.kind)} #{alert.rule_id}
            </span>
            <IconButton
              className="ml-auto!"
              color="gray"
              variant="ghost"
              size="1"
              aria-label="关闭预警"
              onClick={() => setAlerts((items) => items.filter((item) => item.id !== alert.id))}
            >
              <Cross2Icon />
            </IconButton>
          </div>
          <p className="my-2">{alert.reason}</p>
          <div className="flex justify-between text-xs tabular-nums text-slate-500">
            <span>触发价 {alert.price}</span>
            <time>{stamp(alert.time)}</time>
          </div>
        </article>
      ))}
    </div>
  )
}
