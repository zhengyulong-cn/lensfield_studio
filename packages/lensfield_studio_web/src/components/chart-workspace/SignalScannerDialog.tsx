import { Button, Dialog, IconButton, Select, Table } from '@radix-ui/themes'
import { useEffect, useState } from 'react'
import type { Watchlist } from './watchlists'

type Signal = { marker: string; markerLabel?: string; time: string; distance: number }
type ScanResult = {
  symbol: string
  time?: string
  error?: string
  emaGap?: { state: string; stateLabel?: string }
  engulfing?: { signals: Signal[]; shadow_ready: boolean }
  macd?: { state: string; stateLabel?: string }
  conclusion?: {
    state: string
    stateLabel?: string
    marker?: string
    markerLabel?: string
    distance?: number
    time?: string
  }
}

export default function SignalScannerDialog({
  open,
  onClose,
  lists,
  initialListId,
}: {
  open: boolean
  onClose: () => void
  lists: Watchlist[]
  initialListId?: number
}) {
  const [listId, setListId] = useState<number | undefined>(initialListId)
  const [rows, setRows] = useState<ScanResult[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setListId(initialListId ?? lists[0]?.id)
      setRows([])
      setError('')
    }
  }, [open, initialListId])

  async function scan() {
    if (!listId) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/v1/signals/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ watchlist_id: listId }),
      })
      const result = await response.json()
      if (!response.ok)
        throw new Error(typeof result.message === 'string' ? result.message : '扫描失败')
      setRows(result.results)
    } catch (err) {
      setError(err instanceof Error ? err.message : '扫描失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose()
      }}
    >
      <Dialog.Content
        aria-describedby={undefined}
        maxWidth="1100px"
        className="flex h-[min(720px,85vh)] max-h-[85vh] flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between">
          <Dialog.Title className="mb-0!">技术信号扫描</Dialog.Title>
          <Dialog.Close>
            <IconButton type="button" variant="ghost" color="gray" size="2" aria-label="关闭">
              ×
            </IconButton>
          </Dialog.Close>
        </div>
        <p className="mt-2 text-sm text-slate-500">
          30 分钟 K 线 · EMA20/120 · 包含形态 · MACD（4, 20, 12）
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label className="text-sm font-medium" htmlFor="scan-list">
            自选列表
          </label>
          <Select.Root
            value={listId ? String(listId) : undefined}
            onValueChange={(value) => {
              setListId(Number(value))
              setRows([])
            }}
          >
            <Select.Trigger
              id="scan-list"
              placeholder={lists.length ? '选择自选列表' : '暂无自选列表'}
            />
            <Select.Content>
              {lists.map((list) => (
                <Select.Item key={list.id} value={String(list.id)}>
                  {list.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <Button type="button" disabled={!listId || busy} onClick={() => void scan()}>
            {busy ? '扫描中…' : '刷新扫描'}
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200">
          <Table.Root variant="surface" size="2" className="min-w-190">
            <Table.Header className="sticky top-0 z-1 bg-white">
              <Table.Row>
                <Table.ColumnHeaderCell>合约</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>K线时间</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>EMA20和EMA120状态</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>最近包含 / 影线</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>MACD 柱</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell>结论</Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {rows.map((row) => (
                <Table.Row key={row.symbol}>
                  <Table.RowHeaderCell>{row.symbol}</Table.RowHeaderCell>
                  <Table.Cell className="text-slate-500">
                    {row.time
                      ? new Date(row.time).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
                      : '—'}
                  </Table.Cell>
                  {row.error ? (
                    <Table.Cell colSpan={4} className="text-slate-500">
                      {row.error}
                    </Table.Cell>
                  ) : (
                    <>
                      <Table.Cell>{row.emaGap?.stateLabel ?? row.emaGap?.state}</Table.Cell>
                      <Table.Cell>
                        {row.engulfing?.signals.length ? (
                          <div className="flex flex-wrap gap-2">
                            {row.engulfing.signals.map((signal) => (
                              <span
                                key={signal.marker}
                                className="rounded bg-slate-100 px-2 py-1"
                                title={new Date(signal.time).toLocaleString('zh-CN', {
                                  timeZone: 'Asia/Shanghai',
                                })}
                              >
                                {signal.markerLabel ?? signal.marker} {signal.distance} 根前 ·{' '}
                                {new Date(signal.time).toLocaleString('zh-CN', {
                                  timeZone: 'Asia/Shanghai',
                                  month: '2-digit',
                                  day: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            ))}
                          </div>
                        ) : (
                          '暂无'
                        )}
                        {!row.engulfing?.shadow_ready && (
                          <span className="block text-xs text-slate-400">影线计算需 150 根</span>
                        )}
                      </Table.Cell>
                      <Table.Cell>{row.macd?.stateLabel ?? row.macd?.state}</Table.Cell>
                      <Table.Cell>
                        <span
                          className={
                            row.conclusion?.state === 'POTENTIAL_OPPORTUNITY'
                              ? 'font-semibold text-teal-700'
                              : row.conclusion?.state === 'NEEDS_ADJUSTMENT'
                                ? 'text-amber-700'
                                : 'text-slate-400'
                          }
                        >
                          {row.conclusion?.stateLabel ?? row.conclusion?.state ?? '-'}
                        </span>
                        {row.conclusion?.marker && (
                          <span className="ml-2">
                            {row.conclusion.markerLabel ?? row.conclusion.marker} ·{' '}
                            {row.conclusion.distance} 根前
                          </span>
                        )}
                      </Table.Cell>
                    </>
                  )}
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
          {!rows.length && (
            <p className="p-6 text-center text-sm text-slate-500">选择自选列表后点击刷新扫描</p>
          )}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  )
}
