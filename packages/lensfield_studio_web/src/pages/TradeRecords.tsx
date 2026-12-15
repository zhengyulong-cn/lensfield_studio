import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Button,
  AlertDialog,
  DropdownMenu,
  IconButton,
  SegmentedControl,
  Select,
  Spinner,
  TextField,
} from '@radix-ui/themes'
import {
  ChevronDownIcon,
  Cross2Icon,
  GearIcon,
  IdCardIcon,
  MagnifyingGlassIcon,
  Pencil1Icon,
  PersonIcon,
  PlusIcon,
  ReaderIcon,
  TrashIcon,
} from '@radix-ui/react-icons'
import ConfirmDialog from '../components/ConfirmDialog'
import { request, saveJson } from '../apis/request'
import AccountDialog from '../features/trade-records/AccountDialog'
import TradeDialog from '../features/trade-records/TradeDialog'
import TradeTable from '../features/trade-records/TradeTable'
import { press } from '../features/trade-records/FormDialog'
import { accountsQuery, tradePath, tradesQuery } from '../features/trade-records/api'
import { filterTrades, type Account, type Trade } from '../features/trade-records/model'
import { deleteTrades } from '../features/trade-records/batch-delete'

function ErrorNotice({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center justify-center gap-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700"
    >
      {error.message}
      {retry && (
        <Button size="1" color="red" variant="soft" onClick={retry}>
          重试
        </Button>
      )}
    </div>
  )
}

function Loading() {
  return (
    <div
      role="status"
      className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-500"
    >
      <Spinner />
      正在加载…
    </div>
  )
}

function Records({ account }: { account: Account }) {
  const client = useQueryClient()
  const query = useQuery(tradesQuery(account.id))
  const [term, setTerm] = useState('')
  const [direction, setDirection] = useState('all')
  const [editor, setEditor] = useState<Trade | 'create' | null>(null)
  const [deleting, setDeleting] = useState<Trade | null>(null)
  const [selected, setSelected] = useState<Set<number>>(() => new Set())
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchError, setBatchError] = useState('')
  const [calibrateOpen, setCalibrateOpen] = useState(false)
  const [calibrationResult, setCalibrationResult] = useState('')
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
  const rows = filterTrades(trades, term, direction)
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
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3 sm:px-4">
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
        <Button className={press} disabled={busy} color="teal" onClick={() => setEditor('create')}>
          <PlusIcon />
          新增记录
        </Button>
      </div>
      {remove.error && <ErrorNotice error={remove.error} />}
      {batchError && <ErrorNotice error={new Error(batchError)} />}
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
          <footer className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 tabular-nums">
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

export default function TradeRecords() {
  const client = useQueryClient()
  const query = useQuery(accountsQuery)
  const [selected, setSelected] = useState<number>()
  const [editor, setEditor] = useState<Account | 'create' | null>(null)
  const [deleting, setDeleting] = useState<Account | null>(null)
  const accounts = query.data ?? []
  const account = accounts.find((item) => item.id === selected) ?? accounts[0]
  const remove = useMutation({
    mutationFn: (id: number) => request<void>(`/accounts/${id}`, { method: 'DELETE' }),
    onSuccess: async (_, id) => {
      await client.invalidateQueries({ queryKey: accountsQuery.queryKey })
      client.removeQueries({ queryKey: tradesQuery(id).queryKey })
    },
  })
  const createAccount = () => {
    remove.reset()
    setEditor('create')
  }
  return (
    <main className="mx-auto flex h-[calc(100dvh-49px)] min-h-[400px] w-full max-w-[1680px] flex-col gap-4 px-3 py-4 text-slate-800 sm:px-5 lg:px-7 lg:py-5">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-2 text-xl font-semibold tracking-tight text-slate-950">交易记录</h1>
        {account && (
          <>
            <span className="hidden h-5 w-px bg-slate-200 sm:block" />
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <PersonIcon className="hidden text-slate-500 sm:block" />
              <Select.Root
                value={String(account.id)}
                onValueChange={(value) => {
                  setSelected(Number(value))
                  remove.reset()
                }}
              >
                <Select.Trigger
                  aria-label="选择交易账户"
                  className="max-w-[min(60vw,320px)]! cursor-pointer!"
                />
                <Select.Content color="teal" position="popper" className="max-w-[calc(100vw-2rem)]">
                  {accounts.map((item) => (
                    <Select.Item key={item.id} value={String(item.id)}>
                      <span className="block truncate" title={`${item.name} · ${item.account}`}>
                        {item.name} · {item.account}
                      </span>
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                  <Button
                    color="gray"
                    variant="ghost"
                    className={`mx-0! ${press}`}
                    disabled={remove.isPending}
                  >
                    <GearIcon />
                    账户管理
                    <ChevronDownIcon />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content color="teal" align="end" variant="soft">
                  <DropdownMenu.Item onSelect={createAccount}>
                    <PlusIcon />
                    新增账户
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    onSelect={() => {
                      remove.reset()
                      setEditor(account)
                    }}
                  >
                    <Pencil1Icon />
                    编辑当前账户
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator />
                  <DropdownMenu.Item color="red" onSelect={() => setDeleting(account)}>
                    <TrashIcon />
                    删除当前账户
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </div>
          </>
        )}
      </header>
      {remove.error && <ErrorNotice error={remove.error} />}
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={() => void query.refetch()} />
      ) : account ? (
        <Records key={account.id} account={account} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-center shadow-xs">
          <span className="rounded-2xl bg-teal-50 p-4 text-teal-700">
            <IdCardIcon width={30} height={30} />
          </span>
          <h2 className="text-base font-semibold text-slate-900">添加第一个交易账户</h2>
          <p className="text-sm text-slate-500">每个账户单独保存交易记录、复盘笔记和截图。</p>
          <Button color="teal" className={`mt-2! ${press}`} onClick={createAccount}>
            <PlusIcon />
            新增账户
          </Button>
        </div>
      )}
      {editor && (
        <AccountDialog
          account={editor === 'create' ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={async (saved) => {
            await client.invalidateQueries({ queryKey: accountsQuery.queryKey })
            setSelected(saved.id)
            setEditor(null)
          }}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title="删除交易账户"
        description={`确定删除账户「${deleting?.name}」吗？含有交易记录的账户无法删除。`}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
          setDeleting(null)
        }}
      />
    </main>
  )
}
