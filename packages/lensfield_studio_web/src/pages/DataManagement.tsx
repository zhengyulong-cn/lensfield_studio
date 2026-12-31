import { useMemo, useRef, useState } from 'react'
import { Button, Checkbox, IconButton, Progress, Spinner, TextField } from '@radix-ui/themes'
import {
  CheckCircledIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Cross2Icon,
  DownloadIcon,
  ExclamationTriangleIcon,
  MagnifyingGlassIcon,
  ReloadIcon,
} from '@radix-ui/react-icons'
import ConfirmDialog from '../components/ConfirmDialog'
import { contractKey, contractRef } from '../components/chart-workspace/watchlists'
import { filterContracts, toggleSelection } from '../features/data-management/contracts'
import { useMarketData } from '../features/data-management/useMarketData'
import ContractTable from '../features/data-management/ContractTable'
import WatchlistFilter from '../features/data-management/WatchlistFilter'

const PAGE_SIZE = 100
const press =
  'enabled:cursor-pointer! motion-safe:transition-transform motion-safe:duration-150 motion-safe:enabled:active:scale-[0.97]'

export default function DataManagement() {
  const {
    rows,
    lists,
    action,
    run,
    job,
    jobError,
    notice,
    dismiss,
    saving,
    setRealtime,
    loading,
    error,
    retry,
  } = useMarketData()
  const [search, setSearch] = useState('')
  const [onlyWithKlines, setOnlyWithKlines] = useState(false)
  const [watchlist, setWatchlist] = useState<string[] | null>(null)
  const [selected, setSelected] = useState(() => new Set<string>())
  const [page, setPage] = useState(0)
  const [deleteKey, setDeleteKey] = useState<string | null>(null)
  const [dismissedJob, setDismissedJob] = useState<string | null>(null)
  const scrollArea = useRef<HTMLDivElement>(null)

  const filtered = useMemo(
    () => filterContracts(rows, search, onlyWithKlines, watchlist),
    [rows, search, onlyWithKlines, watchlist],
  )
  const matches = useMemo(() => filtered.map(contractKey), [filtered])
  const chosen = matches.filter((key) => selected.has(key))
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)
  const start = currentPage * PAGE_SIZE
  const visible = filtered.slice(start, start + PAGE_SIZE)
  const hasFilter = Boolean(search || onlyWithKlines || watchlist)
  const busy = !!action || job?.status === 'running'
  const savingSwitch = Object.keys(saving).length > 0
  const updates = action?.type === 'update' ? action.keys : []
  const updating =
    job?.status === 'running' && job.kind === 'klines' && job.current
      ? rows.find((row) => `${row.exchange}.${row.contract}` === job.current)
      : undefined
  const deleting = deleteKey ? contractRef(deleteKey) : null

  function goToPage(next: number) {
    setPage(next)
    if (scrollArea.current) scrollArea.current.scrollTop = 0
  }

  function resetFilters() {
    setSearch('')
    setOnlyWithKlines(false)
    setWatchlist(null)
    goToPage(0)
  }

  function startUpdate(keys: string[]) {
    run({ type: 'update', keys }, { onSuccess: () => setSelected(new Set()) })
  }

  return (
    <main className="flex h-[calc(100dvh-49px)] min-h-0 w-full min-w-0 flex-col gap-3 px-3 py-3 text-slate-800 sm:gap-4 sm:px-5 sm:py-4 lg:px-7">
      <div className="flex max-h-[30dvh] shrink-0 flex-wrap items-center gap-x-5 gap-y-2 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <h1 className="text-xl font-semibold tracking-tight text-slate-950">数据管理</h1>
        {!loading && !error && (
          <div className="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums sm:order-none sm:w-auto sm:border-l sm:border-slate-200 sm:pl-5">
            <span>
              全部合约 <strong className="ml-1 font-semibold text-slate-800">{rows.length}</strong>
            </span>
            <span>
              有 5 分钟 K 线{' '}
              <strong className="ml-1 font-semibold text-slate-800">
                {rows.filter((r) => r.count > 0).length}
              </strong>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-teal-600" />
              实时采集{' '}
              <strong className="font-semibold text-teal-700">
                {rows.filter((r) => r.realtimeEnabled).length}
              </strong>
            </span>
          </div>
        )}
        <Button
          type="button"
          color="teal"
          variant="surface"
          className={`ml-auto! ${press}`}
          disabled={busy || savingSwitch || loading}
          onClick={() => run({ type: 'catalogue' })}
        >
          {action?.type === 'catalogue' ||
          (job?.status === 'running' && job.kind === 'catalogue') ? (
            <Spinner size="1" />
          ) : (
            <ReloadIcon />
          )}
          {action?.type === 'catalogue' || (job?.status === 'running' && job.kind === 'catalogue')
            ? '正在同步合约'
            : '同步合约列表'}
        </Button>
      </div>

      <section
        aria-label="合约数据"
        className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
      >
        <div className="flex max-h-[35dvh] shrink-0 flex-wrap items-center gap-3 overflow-y-auto overscroll-contain p-3 sm:px-4 [scrollbar-width:thin]">
          <div className="min-w-40 flex-1 sm:max-w-72">
            <TextField.Root
              color="teal"
              type="text"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                goToPage(0)
              }}
              placeholder="搜索合约名称或代码"
              aria-label="搜索合约名称或代码"
            >
              <TextField.Slot>
                <MagnifyingGlassIcon />
              </TextField.Slot>
              {search && (
                <TextField.Slot side="right">
                  <IconButton
                    type="button"
                    variant="ghost"
                    color="gray"
                    size="1"
                    aria-label="清空搜索"
                    onClick={() => {
                      setSearch('')
                      goToPage(0)
                    }}
                  >
                    <Cross2Icon />
                  </IconButton>
                </TextField.Slot>
              )}
            </TextField.Root>
          </div>
          <WatchlistFilter
            lists={lists}
            value={watchlist}
            onChange={(value) => {
              setWatchlist(value)
              goToPage(0)
            }}
          />
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
            <Checkbox
              color="teal"
              checked={onlyWithKlines}
              onCheckedChange={(checked) => {
                setOnlyWithKlines(checked === true)
                goToPage(0)
              }}
            />
            仅看有 K 线
          </label>
          {hasFilter && (
            <Button variant="ghost" color="teal" size="1" className={press} onClick={resetFilters}>
              重置
            </Button>
          )}
          <div className="ml-auto flex items-center gap-4">
            {selected.size > 0 && (
              <Button
                variant="ghost"
                color="gray"
                size="1"
                className={press}
                onClick={() => setSelected(new Set())}
              >
                清空选择
              </Button>
            )}
            <Button
              type="button"
              color="teal"
              className={press}
              disabled={busy || savingSwitch || !chosen.length || !!error || loading}
              onClick={() => startUpdate(chosen)}
            >
              {job?.status === 'running' && job.kind === 'klines' ? (
                <>
                  <Spinner size="1" />
                  更新中 {job.processed}/{job.total}
                </>
              ) : (
                <>
                  <DownloadIcon />
                  批量更新{chosen.length > 0 && ` (${chosen.length})`}
                </>
              )}
            </Button>
          </div>
        </div>

        {jobError && (
          <div
            role="alert"
            className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900"
          >
            无法获取同步任务状态，正在重试；后台任务可能仍在运行。
          </div>
        )}
        {job && (job.status === 'running' || dismissedJob !== job.id) && (
          <div className="shrink-0 border-t border-slate-100 bg-slate-50 px-4 py-3" role="status">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-800">
                {job.kind === 'catalogue' ? '合约列表同步' : 'K 线更新'} ·{' '}
                {job.status === 'running'
                  ? job.phase === 'saving'
                    ? '正在保存'
                    : job.phase === 'refreshing'
                      ? '正在刷新订阅'
                      : '进行中'
                  : job.status === 'completed'
                    ? '已完成'
                    : '未完成'}
              </span>
              <span className="flex items-center gap-2 text-slate-500 tabular-nums">
                {job.total === null
                  ? '正在获取合约列表…'
                  : `${job.processed} / ${job.total} · ${job.total ? Math.round((job.processed / job.total) * 100) : 0}%`}
                {job.status !== 'running' && (
                  <IconButton
                    aria-label="关闭同步结果"
                    size="1"
                    color="gray"
                    variant="ghost"
                    onClick={() => setDismissedJob(job.id)}
                  >
                    <Cross2Icon />
                  </IconButton>
                )}
              </span>
            </div>
            <Progress
              className="mt-2 w-full"
              size="1"
              color="teal"
              max={job.total || 1}
              value={job.total === null ? null : job.processed}
              aria-label="同步进度"
            />
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
              {job.kind === 'klines' && (
                <span>
                  成功 {job.succeeded} · 失败 {job.failed}
                </span>
              )}
              {job.kind === 'catalogue' && job.status === 'completed' && (
                <span>已同步 {job.succeeded} 个合约</span>
              )}
              {job.current && <span>当前：{job.current}</span>}
              {job.error && <span className="text-red-700">{job.error}</span>}
            </div>
            {!!job.failures.length && (
              <div className="mt-2 max-h-20 overflow-auto text-xs text-red-700">
                {job.failures.map((failure, index) => (
                  <p key={index}>{failure}</p>
                ))}
              </div>
            )}
          </div>
        )}

        {error ? (
          <div
            role="alert"
            className="flex items-center gap-2 bg-red-50 px-4 py-2 text-sm text-red-800"
          >
            <ExclamationTriangleIcon />
            {error.message}
            <Button color="red" variant="soft" size="1" onClick={retry}>
              重试
            </Button>
          </div>
        ) : (
          notice && (
            <div
              className={`flex items-start gap-2 px-4 py-2 text-sm ${notice.failures?.length ? 'bg-amber-50 text-amber-900' : 'bg-teal-50 text-teal-800'}`}
            >
              {notice.failures?.length ? (
                <ExclamationTriangleIcon className="mt-0.5 shrink-0" />
              ) : (
                <CheckCircledIcon className="mt-0.5 shrink-0" />
              )}
              <div
                role={notice.failures?.length ? 'alert' : 'status'}
                className="max-h-24 overflow-auto break-words"
              >
                {notice.message}
                {notice.failures?.map((failure, i) => (
                  <p key={i} className="text-xs">
                    {failure}
                  </p>
                ))}
              </div>
              <IconButton
                aria-label="关闭提示"
                className="ml-auto!"
                size="1"
                variant="ghost"
                color="gray"
                onClick={dismiss}
              >
                <Cross2Icon />
              </IconButton>
            </div>
          )
        )}

        <div
          ref={scrollArea}
          className="relative isolate min-h-0 flex-1 overflow-auto overscroll-contain [scroll-padding-top:40px]"
        >
          {loading ? (
            <p
              role="status"
              className="flex h-full items-center justify-center gap-2 text-sm text-slate-500"
            >
              <Spinner />
              正在加载合约数据…
            </p>
          ) : visible.length ? (
            <ContractTable
              rows={visible}
              selected={selected}
              total={matches.length}
              selectAll={
                !chosen.length ? false : chosen.length === matches.length ? true : 'indeterminate'
              }
              onSelect={(keys, checked) =>
                setSelected((current) => toggleSelection(current, keys ?? matches, checked))
              }
              busy={busy || !!error}
              updating={updating ? contractKey(updating) : updates.length === 1 ? updates[0] : null}
              saving={saving}
              onRealtime={setRealtime}
              onUpdate={(key) => startUpdate([key])}
              onDelete={setDeleteKey}
            />
          ) : (
            !error && (
              <div className="flex h-full flex-col items-center justify-center gap-3 border-t border-slate-100 text-sm text-slate-500">
                <MagnifyingGlassIcon width={24} height={24} className="text-slate-400" />
                {hasFilter ? (
                  <>
                    没有符合条件的合约
                    <Button variant="soft" color="teal" onClick={resetFilters}>
                      清除筛选
                    </Button>
                  </>
                ) : (
                  '暂无合约数据，请先同步合约列表'
                )}
              </div>
            )
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500 tabular-nums">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {matches.length ? `${start + 1}–${start + visible.length} · ` : ''}共 {matches.length}{' '}
              个合约
            </span>
            {selected.size > 0 ? (
              <span className="text-teal-700">
                当前筛选已选 {chosen.length} 个
                {selected.size > chosen.length &&
                  `，另有 ${selected.size - chosen.length} 个不参与更新`}
              </span>
            ) : (
              pageCount > 1 && <span className="hidden sm:inline">勾选表头可跨页全选</span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <IconButton
              type="button"
              size="1"
              variant="surface"
              color="gray"
              aria-label="上一页"
              className={press}
              disabled={!currentPage}
              onClick={() => goToPage(currentPage - 1)}
            >
              <ChevronLeftIcon />
            </IconButton>
            <span className="text-slate-700">
              {currentPage + 1} / {pageCount}
            </span>
            <IconButton
              type="button"
              size="1"
              variant="surface"
              color="gray"
              aria-label="下一页"
              className={press}
              disabled={currentPage >= pageCount - 1}
              onClick={() => goToPage(currentPage + 1)}
            >
              <ChevronRightIcon />
            </IconButton>
          </div>
        </footer>
      </section>
      <ConfirmDialog
        open={!!deleting}
        title="删除 K 线数据"
        description={
          deleting
            ? `确定删除 ${deleting.exchange}.${deleting.contract} 的全部 5 分钟 K 线吗？合约信息和自选列表将保留。`
            : ''
        }
        onClose={() => setDeleteKey(null)}
        onConfirm={() => {
          if (deleteKey) run({ type: 'delete', key: deleteKey })
          setDeleteKey(null)
        }}
      />
    </main>
  )
}
