import { Cross2Icon, Crosshair2Icon, ReloadIcon } from '@radix-ui/react-icons'
import { interactive } from '../controls'
import { Button, Checkbox, Dialog, IconButton, Select, Spinner, Table } from '@radix-ui/themes'
import { useState } from 'react'
import type { Watchlist } from '../watchlists'
import type { ScanResult, ScanSignals } from '../types'

type ScanCache = { watchlistId: number; updatedAt: string; results: ScanResult[] }
const SCAN_CACHE_PREFIX = 'lensfield:signal-scan:v3:'

function readCache(id: number | undefined): ScanCache | null {
  if (id === undefined) return null
  try {
    const cached = JSON.parse(
      localStorage.getItem(`${SCAN_CACHE_PREFIX}${id}`) ?? 'null',
    ) as ScanCache | null
    return cached?.watchlistId === id ? cached : null
  } catch {
    return null
  }
}

export default function SignalScannerDialog({
  open,
  onClose,
  lists,
  initialListId,
  scanSignals,
}: {
  open: boolean
  onClose: () => void
  lists: Watchlist[]
  initialListId?: number
  scanSignals: ScanSignals
}) {
  const [listId, setListId] = useState<number | undefined>(() => initialListId ?? lists[0]?.id)
  const [rows, setRows] = useState<ScanResult[]>(
    () => readCache(initialListId ?? lists[0]?.id)?.results ?? [],
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [onlyOpportunities, setOnlyOpportunities] = useState(false)
  const [onlyAdxExpansion, setOnlyAdxExpansion] = useState(false)

  async function scan() {
    if (!listId) return
    setBusy(true)
    setError('')
    try {
      const results = await scanSignals(listId)
      const updatedAt = new Date().toISOString()
      setRows(results)
      localStorage.setItem(
        `${SCAN_CACHE_PREFIX}${listId}`,
        JSON.stringify({
          watchlistId: listId,
          updatedAt,
          results,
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
        className="flex! h-[min(720px,85dvh)] max-h-[85dvh]! flex-col overflow-hidden! max-sm:p-4!"
      >
        <div className="flex items-center justify-between">
          <Dialog.Title size="4" className="mb-0! flex items-center gap-2 text-slate-900">
            <Crosshair2Icon width={18} height={18} className="text-teal-700" />
            技术信号扫描
          </Dialog.Title>
          <Dialog.Close>
            <IconButton type="button" variant="ghost" color="gray" size="2" aria-label="关闭">
              <Cross2Icon />
            </IconButton>
          </Dialog.Close>
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          30 分钟 K 线 · 包含形态 · MACD（4, 20, 12）· ADX
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="text-sm font-medium" htmlFor="scan-list">
            自选列表
          </label>
          <Select.Root
            value={listId ? String(listId) : undefined}
            onValueChange={(value) => {
              setListId(Number(value))
              setRows(readCache(Number(value))?.results ?? [])
            }}
          >
            <Select.Trigger
              className="max-w-48! cursor-pointer!"
              id="scan-list"
              placeholder={lists.length ? '选择自选列表' : '暂无自选列表'}
            />
            <Select.Content color="teal">
              {lists.map((list) => (
                <Select.Item key={list.id} value={String(list.id)}>
                  {list.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <Button
            type="button"
            color="teal"
            className={interactive}
            disabled={!listId || busy}
            onClick={() => void scan()}
          >
            {busy ? (
              <>
                <Spinner size="1" />
                扫描中…
              </>
            ) : (
              <>
                <ReloadIcon />
                刷新扫描
              </>
            )}
          </Button>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-slate-600">
            <Checkbox
              color="teal"
              checked={onlyOpportunities}
              onCheckedChange={(checked) => setOnlyOpportunities(checked === true)}
            />
            只看潜在机会
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-slate-600">
            <Checkbox
              color="teal"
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
                  <span className="ml-auto text-xs text-slate-500 tabular-nums">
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
        <div className="relative mt-4 min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200">
          <Table.Root
            variant="ghost"
            size="2"
            className="h-full! tabular-nums [&_table]:min-w-[1060px] [&_td]:align-middle! [&_th]:align-middle!"
          >
            <Table.Header className="sticky top-0 z-1 bg-slate-50 text-xs text-slate-600">
              <Table.Row>
                <Table.ColumnHeaderCell className="w-32">合约</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-40">K 线时间</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-96">最近包含 / 影线</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-32">MACD 柱</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-32">ADX 状态</Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="w-44">结论</Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {visibleRows.map((row) => (
                <Table.Row className="hover:bg-slate-50" key={`${row.exchange}:${row.contract}`}>
                  <Table.RowHeaderCell>
                    {row.contractName || row.contract}
                    <span className="block font-mono text-xs text-slate-500">{row.contract}</span>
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
                                className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700"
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
            <p className="pointer-events-none absolute inset-x-0 top-12 p-6 text-center text-sm text-slate-500">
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
