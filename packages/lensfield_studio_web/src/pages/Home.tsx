import { useQuery } from '@tanstack/react-query'
import {
  ArrowRightIcon,
  BarChartIcon,
  BellIcon,
  CalendarIcon,
  ClipboardIcon,
  CounterClockwiseClockIcon,
  DashboardIcon,
  LayersIcon,
  TargetIcon,
} from '@radix-ui/react-icons'
import { Link } from 'react-router'
import { request } from '../apis/request'
import { useWatchlists } from '../features/chart-data/workspaceData'
import { isExpired, rulesQuery } from '../features/alerts/rules'
import { accountsQuery, tradesQuery } from '../features/trade-records/api'
import { displayNumber, selectedAccount } from '../features/trade-records/model'
import { sortForReview } from '../features/trade-records/review'
import { currentTradeDay } from '../features/review-journal/model'

const linkStyle =
  'group flex min-w-0 items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-300 hover:bg-teal-50/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 sm:p-5'
const iconStyle = 'grid size-10 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-700'
const amount = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function QuickLink({
  to,
  title,
  description,
  icon: Icon,
  external = false,
}: {
  to: string
  title: string
  description: string
  icon: typeof DashboardIcon
  external?: boolean
}) {
  return (
    <Link
      to={to}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      className={linkStyle}
    >
      <span className={iconStyle}>
        <Icon width={19} height={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        <span className="mt-1 block text-xs leading-5 text-slate-500">{description}</span>
      </span>
      <ArrowRightIcon className="shrink-0 text-slate-400 group-hover:text-teal-700" />
    </Link>
  )
}

export default function Home() {
  const accounts = useQuery(accountsQuery)
  const account = selectedAccount(accounts.data ?? [])
  const trades = useQuery({ ...tradesQuery(account?.id ?? 0), enabled: !!account })
  const alerts = useQuery({ ...rulesQuery, refetchInterval: 30000 })
  const watchlists = useWatchlists()
  const journals = useQuery({
    queryKey: ['review-journals', 'dates'],
    queryFn: ({ signal }) => request<string[]>('/review-journals', { signal }),
  })
  const day = currentTradeDay()
  const recent = sortForReview(trades.data ?? []).slice(0, 3)
  const activeRules = alerts.data?.filter(
    (rule) => rule.enabled && !rule.triggered && !isExpired(rule, alerts.dataUpdatedAt),
  ).length
  const uniqueSymbols = new Set(watchlists.lists.flatMap((list) => list.symbols)).size
  const journalText = journals.isError
    ? '加载失败'
    : journals.isPending
      ? '加载中…'
      : journals.data.includes(day)
        ? '已记录'
        : '尚未记录'
  const accountLabel = accounts.isError
    ? '账户加载失败'
    : accounts.isPending
      ? '正在加载账户…'
      : account
        ? `${account.name} · ${account.account}`
        : '尚未添加交易账户'

  return (
    <main className="mx-auto w-full max-w-[1600px] px-4 py-7 sm:px-6 sm:py-10 lg:px-10">
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-slate-200 pb-6">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-teal-700">LENSFIELD STUDIO</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            交易工作台
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            观察市场，记录交易，整理每一次思考。
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm">
          <CalendarIcon className="text-teal-700" />
          <span className="text-slate-500">当前交易日</span>
          <time dateTime={day} className="font-semibold text-slate-800 tabular-nums">
            {day}
          </time>
        </div>
      </header>

      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-7">
          <section
            aria-labelledby="market-heading"
            className="overflow-hidden rounded-2xl bg-slate-900 text-white"
          >
            <div className="flex flex-wrap items-end justify-between gap-6 p-6 sm:p-8">
              <div className="max-w-lg">
                <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-teal-300">
                  <span className="size-1.5 rounded-full bg-teal-400" />
                  市场观察
                </div>
                <h2 id="market-heading" className="mt-4 text-xl font-semibold sm:text-2xl">
                  从图表开始，发现市场结构
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  切换周期、分析指标、绘制图形，也可以在图表中查看预警和交易复盘。
                </p>
                <Link
                  to="/charts"
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  打开图表 <ArrowRightIcon />
                </Link>
              </div>
              <div className="flex gap-8 border-l border-white/15 pl-6 text-sm sm:gap-10">
                <div>
                  <div className="text-xs text-slate-400">自选列表</div>
                  <div className="mt-2 text-2xl font-semibold tabular-nums">
                    {watchlists.error ? '—' : watchlists.pending ? '…' : watchlists.lists.length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">自选合约</div>
                  <div className="mt-2 text-2xl font-semibold tabular-nums">
                    {watchlists.error ? '—' : watchlists.pending ? '…' : uniqueSymbols}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section aria-labelledby="tools-heading">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="tools-heading" className="text-sm font-semibold text-slate-900">
                常用功能
              </h2>
              <span className="text-xs text-slate-400">从观察到复盘</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <QuickLink
                to="/opportunity-scan"
                title="机会扫描"
                description="查看多周期结构与交易机会"
                icon={TargetIcon}
                external
              />
              <QuickLink
                to="/opening-lots"
                title="开仓手数"
                description="按账户资金与波动仓位估算手数"
                icon={BarChartIcon}
              />
              <QuickLink
                to="/trade-records"
                title="交易记录"
                description="管理交易记录与账户分析"
                icon={ClipboardIcon}
              />
              <QuickLink
                to="/review-journal"
                title="复盘日志"
                description="记录机会、纪律与每日思考"
                icon={CalendarIcon}
              />
              <QuickLink
                to="/data"
                title="数据管理"
                description="管理合约、K 线同步与实时采集"
                icon={LayersIcon}
              />
              <QuickLink
                to="/charts"
                title="预警监控"
                description="在图表侧边栏管理预警和触发日志"
                icon={BellIcon}
              />
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-4" aria-label="工作台概览">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">默认交易账户</h2>
              <Link
                to="/trade-records"
                className="text-xs font-medium text-teal-700 hover:text-teal-900"
              >
                账户管理 →
              </Link>
            </div>
            <p className="mt-4 break-all text-sm font-medium text-slate-800">{accountLabel}</p>
            <div className="mt-4 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">账户资金</p>
              <p className="mt-1.5 text-xl font-semibold text-slate-900 tabular-nums">
                {account?.capital != null ? `¥ ${amount.format(account.capital)}` : '—'}
              </p>
            </div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">工作台状态</h2>
            <div className="mt-3 divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="flex items-center gap-2 text-slate-500">
                  <BellIcon />
                  运行中的预警
                </span>
                <span className="font-medium text-slate-800 tabular-nums">
                  {alerts.isError ? '加载失败' : alerts.isPending ? '加载中…' : `${activeRules} 条`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <span className="flex items-center gap-2 text-slate-500">
                  <CalendarIcon />
                  当日复盘
                </span>
                <Link
                  to="/review-journal"
                  className="font-medium text-teal-700 hover:text-teal-900"
                >
                  {journalText}
                </Link>
              </div>
            </div>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CounterClockwiseClockIcon className="text-teal-700" />
                最近交易
              </h2>
              <Link
                to="/trade-records"
                className="text-xs font-medium text-teal-700 hover:text-teal-900"
              >
                查看全部 →
              </Link>
            </div>
            {accounts.isPending || (!!account && trades.isPending) ? (
              <p className="py-5 text-xs text-slate-400">正在加载…</p>
            ) : accounts.isError || trades.isError ? (
              <p className="py-5 text-xs text-slate-500">交易记录加载失败</p>
            ) : !account ? (
              <p className="py-5 text-xs text-slate-400">添加账户后查看交易记录</p>
            ) : !recent.length ? (
              <p className="py-5 text-xs text-slate-400">当前账户暂无交易记录</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {recent.map((trade) => (
                  <div key={trade.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {trade.contract}{' '}
                        <span
                          className={trade.direction === 'long' ? 'text-red-600' : 'text-green-700'}
                        >
                          {trade.direction === 'long' ? '多' : '空'}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {trade.close_time
                          ? `平仓 ${trade.close_time.replace('T', ' ').slice(0, 16)}`
                          : '未平仓'}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-medium tabular-nums ${trade.profit === null ? 'text-slate-400' : trade.profit > 0 ? 'text-red-600' : trade.profit < 0 ? 'text-green-700' : 'text-slate-600'}`}
                    >
                      {trade.profit !== null && trade.profit > 0 ? '+' : ''}
                      {displayNumber(trade.profit)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </main>
  )
}
