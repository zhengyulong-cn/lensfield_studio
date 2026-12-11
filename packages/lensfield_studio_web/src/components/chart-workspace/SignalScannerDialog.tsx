import { Button, Checkbox, Dialog, IconButton, Select, Table } from '@radix-ui/themes'
import { useEffect, useState } from 'react'
import type { Watchlist } from './watchlists'

type Signal = { marker: string; markerLabel?: string; time: string; distance: number }
type ScanResult = {
  exchange: string
  contract: string
  contractName: string
  time?: string
  error?: string
  engulfing?: { signals: Signal[]; shadow_ready: boolean }
  macd?: { state: string; stateLabel?: string }
  adx?: { state: string; stateLabel?: string; adx?: number | string; mode?: string }
  conclusion?: {
    state: string
    stateLabel?: string
    marker?: string
    markerLabel?: string
    distance?: number
    time?: string
  }
}
type ScanCache = { watchlistId: number; updatedAt: string; results: ScanResult[] }
const SCAN_CACHE_PREFIX = 'lensfield:signal-scan:v3:'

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
  const [onlyOpportunities, setOnlyOpportunities] = useState(false)
  const [onlyAdxExpansion, setOnlyAdxExpansion] = useState(false)

  useEffect(() => {
    if (open) {
      setListId(initialListId ?? lists[0]?.id)
      const nextListId = initialListId ?? lists[0]?.id
      let cached: ScanCache | null = null
      if (nextListId) {
        try {
          cached = JSON.parse(
            localStorage.getItem(`${SCAN_CACHE_PREFIX}${nextListId}`) ?? 'null',
          ) as ScanCache | null
        } catch {
          cached = null
        }
      }
      setRows(cached?.watchlistId === nextListId ? cached.results : [])
      setError('')
      setOnlyOpportunities(false)
      setOnlyAdxExpansion(false)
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
      const updatedAt = new Date().toISOString()
      setRows(result.results)
      localStorage.setItem(
        `${SCAN_CACHE_PREFIX}${listId}`,
        JSON.stringify({
          watchlistId: listId,
          updatedAt,
          results: result.results,
        } satisfies ScanCache),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '扫描失败')
    } finally {
      setBusy(false)
    }
  }

  const visibleRows = rows.filter((row) => {
    if (onlyOpportunities && row.conclusion?.state !== 'POTENTIAL_OPPORTUNITY') return false
    if (
      onlyAdxExpansion &&
      !['HIGH_EXPANDING', 'LOW_EXPANDING', 'ULTRA_LOW_DORMANT'].includes(row.adx?.state ?? '')
    )
      return false
    return true
  })

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose()
      }}
    >
      <Dialog.Content
        aria-describedby={undefined}
        maxWidth="1280px"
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
          30 分钟 K 线 · 包含形态 · MACD（4, 20, 12）· ADX
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label className="text-sm font-medium" htmlFor="scan-list">
            自选列表
          </label>
          <Select.Root
            value={listId ? String(listId) : undefined}
            onValueChange={(value) => {
              setListId(Number(value))
              let cached: ScanCache | null = null
              try {
                cached = JSON.parse(
                  localStorage.getItem(`${SCAN_CACHE_PREFIX}${value}`) ?? 'null',
                ) as ScanCache | null
              } catch {
                cached = null
              }
              setRows(cached?.watchlistId === Number(value) ? cached.results : [])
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
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <Checkbox
              checked={onlyOpportunities}
              onCheckedChange={(checked) => setOnlyOpportunities(checked === true)}
            />
            只看潜在机会
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <Checkbox
              checked={onlyAdxExpansion}
              onCheckedChange={(checked) => setOnlyAdxExpansion(checked === true)}
            />
            只看 ADX 发散/低位沉寂
          </label>
          {listId &&
            (() => {
              try {
                const cached = JSON.parse(
                  localStorage.getItem(`${SCAN_CACHE_PREFIX}${listId}`) ?? 'null',
                ) as ScanCache | null
                return cached?.updatedAt ? (
                  <span className="ml-auto text-xs text-slate-400">
                    最近更新：
                    {new Date(cached.updatedAt).toLocaleString('zh-CN', {
                      timeZone: 'Asia/Shanghai',
                    })}
                  </span>
                ) : null
              } catch {
                return null
              }
            })()}
        </div>
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200">
          <Table.Root variant="surface" size="2" className="min-w-295">
            <Table.Header className="sticky top-0 z-1 bg-white">
              <Table.Row>
                <Table.ColumnHeaderCell className="w-32">合约</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-40">K线时间</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-96">最近包含 / 影线</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-32">MACD 柱</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-32">ADX 状态</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-44">结论</Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {visibleRows.map((row) => (
                <Table.Row key={`${row.exchange}:${row.contract}`}>
                  <Table.RowHeaderCell>
                    {row.contractName || row.contract}
                    <span className="block text-xs text-slate-400">{row.contract}</span>
                  </Table.RowHeaderCell>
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
                        <span className="block font-medium">
                          {row.adx?.stateLabel ?? row.adx?.state ?? '-'}
                        </span>
                        {row.adx?.adx !== undefined && row.adx.adx !== null && (
                          <span className="mt-1 block text-xs text-slate-500">
                            ADX {Number(row.adx.adx).toFixed(2)}
                          </span>
                        )}
                      </Table.Cell>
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
          {!visibleRows.length && (
            <p className="p-6 text-center text-sm text-slate-500">
              {rows.length && (onlyOpportunities || onlyAdxExpansion)
                ? '当前筛选条件下没有结果'
                : '选择自选列表后点击刷新扫描'}
            </p>
          )}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  )
}
