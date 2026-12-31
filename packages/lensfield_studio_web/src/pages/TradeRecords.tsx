import { lazy, Suspense, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Button,
  AlertDialog,
  IconButton,
  SegmentedControl,
  Select,
  Tabs,
  TextField,
} from '@radix-ui/themes'
import {
  Cross2Icon,
  BarChartIcon,
  CalendarIcon,
  DownloadIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  ReaderIcon,
  TrashIcon,
  UploadIcon,
} from '@radix-ui/react-icons'
import ConfirmDialog from '../components/ConfirmDialog'
import { request, requestBlob, saveJson } from '../apis/request'
import AccountWorkspace, { ErrorNotice, Loading } from '../features/trade-records/AccountWorkspace'
import TradeDialog from '../features/trade-records/TradeDialog'
import BatchTradeDialog from '../features/trade-records/BatchTradeDialog'
import ExcelImportDialog from '../features/trade-records/ExcelImportDialog'
import TradeTable from '../features/trade-records/TradeTable'
import { press } from '../features/trade-records/FormDialog'
import { tradePath, tradesQuery } from '../features/trade-records/api'
import {
  filterTrades,
  groupTradesByDay,
  type Account,
  type Trade,
} from '../features/trade-records/model'
import { deleteTrades } from '../features/trade-records/batch-delete'

const TradeAnalysis = lazy(() => import('../features/trade-records/analysis/TradeAnalysis'))

function Records({ account }: { account: Account }) {
  const client = useQueryClient()
  const query = useQuery(tradesQuery(account.id))
  const [term, setTerm] = useState('')
  const [direction, setDirection] = useState('all')
  const [day, setDay] = useState('all')
  const [editor, setEditor] = useState<Trade | 'create' | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [excelOpen, setExcelOpen] = useState(false)
  const [importResult, setImportResult] = useState('')
  const [deleting, setDeleting] = useState<Trade | null>(null)
  const [selected, setSelected] = useState<Set<number>>(() => new Set())
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchError, setBatchError] = useState('')
  const [calibrateOpen, setCalibrateOpen] = useState(false)
  const [calibrationResult, setCalibrationResult] = useState('')
  const exportRecords = useMutation({
    mutationFn: (ids: number[]) =>
      requestBlob(`${tradePath(account.id)}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      }),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `trade-records-${account.id}.xlsx`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
  })
  const remove = useMutation({
    mutationFn: (id: number) =>
      request<void>(`${tradePath(account.id)}/${id}`, { method: 'DELETE' }),
    onSuccess: async (_, id) => {
      setSelected((old) => {
        const next = new Set(old)
        next.delete(id)
        return next
      })
      await client.invalidateQueries({ queryKey: tradesQuery(account.id).queryKey })
    },
  })
  const batch = useMutation({
    mutationFn: (ids: number[]) => deleteTrades(account.id, ids),
    onSuccess: async ({ deleted, failed }) => {
      setSelected((old) => {
        const next = new Set(old)
        for (const id of deleted) next.delete(id)
        return next
      })
      setBatchError(
        failed.length
          ? `已删除 ${deleted.length} 条，${failed.length} 条删除失败：${failed.map(({ id, message }) => `#${id} ${message}`).join('；')}`
          : '',
      )
      setBatchOpen(false)
      await client.invalidateQueries({ queryKey: tradesQuery(account.id).queryKey })
    },
  })
  const calibration = useMutation({
    mutationFn: (ids: number[]) =>
      saveJson<{ updated: number[]; skipped: { id: number; reason: string }[] }>(
        `${tradePath(account.id)}/calibrate-profit`,
        'POST',
        { ids },
      ),
    onSuccess: async ({ updated, skipped }) => {
      setCalibrationResult(
        `已校准 ${updated.length} 条${skipped.length ? `，跳过 ${skipped.length} 条：${skipped.map(({ id, reason }) => `#${id} ${reason}`).join('；')}` : '。'}`,
      )
      setCalibrateOpen(false)
      await client.invalidateQueries({ queryKey: tradesQuery(account.id).queryKey })
    },
  })
  const trades = query.data ?? []
  const byDay = groupTradesByDay(trades)
  const days = [...byDay.keys()].sort().reverse()
  const rows = filterTrades(day === 'all' ? trades : (byDay.get(day) ?? []), term, direction)
  const existing = new Set(trades.map((trade) => trade.id))
  const selectedIds = [...selected].filter((id) => existing.has(id))
  const busy = remove.isPending || batch.isPending || calibration.isPending
  function selectRecords(ids: number[], checked: boolean) {
    setSelected((old) => {
      const next = new Set(old)
      for (const id of ids) {
        if (checked) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }
  return (
    <section
      aria-label="交易记录列表"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
    >
      <div className="flex max-h-[35dvh] shrink-0 flex-wrap items-center gap-3 overflow-y-auto overscroll-contain border-b border-slate-200 p-3 sm:px-4 [scrollbar-width:thin]">
        <TextField.Root
          aria-label="搜索合约代码或记录 ID"
          className="min-w-40 flex-1 sm:max-w-72"
          type="text"
          color="teal"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="搜索合约代码或记录 ID"
        >
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
          {term && (
            <TextField.Slot side="right">
              <IconButton
                aria-label="清空搜索"
                size="1"
                color="gray"
                variant="ghost"
                onClick={() => setTerm('')}
              >
                <Cross2Icon />
              </IconButton>
            </TextField.Slot>
          )}
        </TextField.Root>
        <Select.Root value={day} onValueChange={setDay}>
          <Select.Trigger
            aria-label="筛选交易日"
            color="teal"
            className="cursor-pointer! tabular-nums"
          >
            <span className="flex items-center gap-2">
              <CalendarIcon className="text-slate-500" />
              {day === 'all' ? '全部交易日' : day}
            </span>
          </Select.Trigger>
          <Select.Content color="teal" position="popper" className="max-h-80!">
            <Select.Item value="all">全部交易日</Select.Item>
            {days.length > 0 && (
              <Select.Group>
                <Select.Label>当日开仓或平仓</Select.Label>
                {days.map((date) => (
                  <Select.Item key={date} value={date} textValue={date}>
                    <span className="flex min-w-36 justify-between gap-4 tabular-nums">
                      {date}
                      <span className="text-xs opacity-75">{byDay.get(date)?.length} 笔</span>
                    </span>
                  </Select.Item>
                ))}
              </Select.Group>
            )}
          </Select.Content>
        </Select.Root>
        <SegmentedControl.Root aria-label="筛选方向" value={direction} onValueChange={setDirection}>
          <SegmentedControl.Item value="all" className="cursor-pointer!">
            全部
          </SegmentedControl.Item>
          <SegmentedControl.Item value="long" className="cursor-pointer!">
            做多
          </SegmentedControl.Item>
          <SegmentedControl.Item value="short" className="cursor-pointer!">
            做空
          </SegmentedControl.Item>
        </SegmentedControl.Root>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {selectedIds.length > 0 && (
            <>
              <span>已选 {selectedIds.length} 条</span>
              <Button
                color="gray"
                variant="ghost"
                size="1"
                disabled={busy}
                onClick={() => setSelected(new Set())}
              >
                清空
              </Button>
            </>
          )}
          <Button
            color="red"
            variant="soft"
            size="2"
            disabled={busy || !selectedIds.length}
            onClick={() => {
              setBatchError('')
              setBatchOpen(true)
            }}
          >
            <TrashIcon />
            批量删除
          </Button>
          <Button
            color="teal"
            variant="soft"
            size="2"
            disabled={busy || !selectedIds.length}
            onClick={() => {
              calibration.reset()
              setCalibrationResult('')
              setCalibrateOpen(true)
            }}
          >
            批量盈亏校准
          </Button>
        </div>
        <Button
          className={press}
          color="gray"
          variant="soft"
          disabled={busy}
          onClick={() => {
            setImportResult('')
            setExcelOpen(true)
          }}
        >
          <UploadIcon />
          导入 Excel
        </Button>
        <Button
          className={press}
          color="gray"
          variant="soft"
          disabled={query.isFetching || !rows.length}
          loading={exportRecords.isPending}
          onClick={() => exportRecords.mutate(rows.map((row) => row.id))}
        >
          <DownloadIcon />
          导出 Excel
        </Button>
        <Button
          className={press}
          disabled={busy}
          color="teal"
          onClick={() => {
            setImportResult('')
            setImportOpen(true)
          }}
        >
          <PlusIcon />
          批量新增记录
        </Button>
        <Button className={press} disabled={busy} color="teal" onClick={() => setEditor('create')}>
          <PlusIcon />
          新增记录
        </Button>
      </div>
      {remove.error && <ErrorNotice error={remove.error} />}
      {exportRecords.error && <ErrorNotice error={exportRecords.error} />}
      {batchError && <ErrorNotice error={new Error(batchError)} />}
      {importResult && (
        <div
          role="status"
          className="flex items-center gap-3 border-b border-slate-200 bg-teal-50 px-4 py-2 text-sm text-teal-800"
        >
          <span className="flex-1">{importResult}</span>
          <IconButton
            aria-label="关闭导入结果"
            size="1"
            color="teal"
            variant="ghost"
            onClick={() => setImportResult('')}
          >
            <Cross2Icon />
          </IconButton>
        </div>
      )}
      {calibrationResult && (
        <div
          role="status"
          className="flex items-start gap-3 border-b border-slate-200 bg-teal-50 px-4 py-2 text-sm text-teal-800"
        >
          <span className="min-w-0 flex-1">{calibrationResult}</span>
          <IconButton
            aria-label="关闭校准结果"
            size="1"
            color="teal"
            variant="ghost"
            onClick={() => setCalibrationResult('')}
          >
            <Cross2Icon />
          </IconButton>
        </div>
      )}
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <div className="relative isolate min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-width:thin]">
            <TradeTable
              rows={rows}
              selected={selected}
              busy={busy}
              onSelect={selectRecords}
              onEdit={setEditor}
              onDelete={setDeleting}
            />
            {!rows.length && (
              <div className="sticky left-0 flex h-[calc(100%-40px)] flex-col items-center justify-center gap-3 text-center">
                <span className="rounded-xl bg-teal-50 p-3 text-teal-700">
                  <ReaderIcon width={24} height={24} />
                </span>
                <p className="text-sm font-medium text-slate-800">
                  {trades.length ? '没有匹配的交易记录' : '当前账户暂无交易记录'}
                </p>
                {trades.length ? (
                  <Button
                    variant="soft"
                    color="teal"
                    className={press}
                    onClick={() => {
                      setTerm('')
                      setDirection('all')
                      setDay('all')
                    }}
                  >
                    清除筛选
                  </Button>
                ) : (
                  <p className="text-xs text-slate-500">
                    点击「新增记录」录入第一笔交易，平仓信息可以稍后补充。
                  </p>
                )}
              </div>
            )}
          </div>
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500 tabular-nums">
            <span>
              {rows.length === trades.length
                ? `共 ${rows.length} 条记录`
                : `筛选出 ${rows.length} 条，共 ${trades.length} 条`}
            </span>
            <span>开仓时间倒序 · 北京时间</span>
          </footer>
        </>
      )}
      {editor && (
        <TradeDialog
          account={account}
          trade={editor === 'create' ? undefined : editor}
          onClose={() => setEditor(null)}
        />
      )}
      {importOpen && (
        <BatchTradeDialog
          account={account}
          onClose={(created) => {
            setImportOpen(false)
            if (created) setImportResult(`已新增 ${created} 条交易记录。`)
          }}
        />
      )}
      {excelOpen && (
        <ExcelImportDialog
          account={account}
          onClose={(created) => {
            setExcelOpen(false)
            if (created) setImportResult(`已导入 ${created} 条交易记录。`)
          }}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title="删除交易记录"
        description={`确定删除 ${deleting?.contract} 的交易记录 #${deleting?.id} 吗？此操作无法撤销。`}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
          setDeleting(null)
        }}
      />
      <AlertDialog.Root
        open={batchOpen}
        onOpenChange={(open) => {
          if (!batch.isPending) setBatchOpen(open)
        }}
      >
        <AlertDialog.Content maxWidth="420px">
          <AlertDialog.Title>批量删除交易记录</AlertDialog.Title>
          <AlertDialog.Description size="2">
            确定删除已选的 {selectedIds.length} 条交易记录吗？其中{' '}
            {selectedIds.filter((id) => !rows.some((row) => row.id === id)).length}{' '}
            条不在当前筛选结果中。此操作无法撤销。
          </AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-3">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray" disabled={batch.isPending}>
                取消
              </Button>
            </AlertDialog.Cancel>
            <Button color="red" loading={batch.isPending} onClick={() => batch.mutate(selectedIds)}>
              确认删除
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Root>
      <AlertDialog.Root
        open={calibrateOpen}
        onOpenChange={(open) => {
          if (!calibration.isPending) setCalibrateOpen(open)
        }}
      >
        <AlertDialog.Content maxWidth="460px">
          <AlertDialog.Title>批量盈亏校准</AlertDialog.Title>
          <AlertDialog.Description size="2">
            将按合约波动参数重算并覆盖已选 {selectedIds.length} 条记录的操作盈亏，未平仓记录写入
            0，不扣除手续费。
            {selectedIds.some((id) => !rows.some((row) => row.id === id)) &&
              `其中 ${selectedIds.filter((id) => !rows.some((row) => row.id === id)).length} 条不在当前筛选结果中。`}
          </AlertDialog.Description>
          {calibration.error && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {calibration.error.message}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-3">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray" disabled={calibration.isPending}>
                取消
              </Button>
            </AlertDialog.Cancel>
            <Button
              color="teal"
              loading={calibration.isPending}
              onClick={() => calibration.mutate(selectedIds)}
            >
              确认校准
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </section>
  )
}

function AccountViews({ account }: { account: Account }) {
  return (
    <>
      <Tabs.Content
        value="records"
        forceMount
        className="flex min-h-0 min-w-0 flex-1 flex-col data-[state=inactive]:hidden!"
      >
        <Records account={account} />
      </Tabs.Content>
      <Tabs.Content
        value="analysis"
        className="flex min-h-0 min-w-0 flex-1 flex-col data-[state=inactive]:hidden!"
      >
        <Suspense fallback={<Loading />}>
          <TradeAnalysis account={account} />
        </Suspense>
      </Tabs.Content>
    </>
  )
}

export default function TradeRecords() {
  return (
    <Tabs.Root defaultValue="records">
      <AccountWorkspace
        title="交易记录"
        content={AccountViews}
        headerActions={
          <Tabs.List aria-label="交易记录视图" color="teal" className="ml-auto">
            <Tabs.Trigger value="records" className="cursor-pointer!">
              <ReaderIcon className="mr-1.5" />
              交易记录
            </Tabs.Trigger>
            <Tabs.Trigger value="analysis" className="cursor-pointer!">
              <BarChartIcon className="mr-1.5" />
              记录分析
            </Tabs.Trigger>
          </Tabs.List>
        }
      />
    </Tabs.Root>
  )
}
