import { useMemo, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { QuestionMarkCircledIcon } from '@radix-ui/react-icons'
import { Tooltip } from '@radix-ui/themes'
import { ErrorNotice, Loading } from '../AccountWorkspace'
import { tradesQuery } from '../api'
import type { Account } from '../model'
import { analyzeTrades, type TradeStats } from './statistics'
import { money, profitColor } from './format'
import ReturnChart from './ReturnChart'
import TradingCalendar from './TradingCalendar'

function Metric({
  title,
  value,
  detail,
  help,
  color = 'text-slate-950',
}: {
  title: string
  value: string
  detail: ReactNode
  help: string
  color?: string
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-1 rounded-xl border border-slate-200 bg-white px-4 py-2 shadow-xs first:max-sm:col-span-2">
      <dt className="flex items-center gap-1 text-[13px] font-medium text-slate-600">
        {title}
        <Tooltip content={help} delayDuration={300} className="max-w-64!">
          <button
            type="button"
            aria-label={title + '计算方式'}
            className="inline-grid size-5 cursor-help place-items-center rounded text-slate-400 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-teal-600"
          >
            <QuestionMarkCircledIcon />
          </button>
        </Tooltip>
      </dt>
      <dd
        className={`text-[clamp(1.25rem,1.75vw,1.75rem)] leading-tight font-semibold tracking-tight wrap-anywhere ${color}`}
      >
        {value}
      </dd>
      <dd className="text-xs leading-4 text-slate-500">{detail}</dd>
    </div>
  )
}

function Overview({ stats }: { stats: TradeStats }) {
  const { points, winRate, payoff, profitFactor } = stats
  const hasResults = points.length > 0
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Metric
        title="净盈亏"
        value={money(hasResults ? stats.net : null, true)}
        color={profitColor(stats.net)}
        help="已平仓且已填写操作盈亏的记录，逐笔扣除手续费后求和。金额单位为元。"
        detail={<>最大回撤 {money(hasResults ? -stats.drawdown : null)} 元</>}
      />
      <Metric
        title="手续费"
        value={money(stats.fees)}
        help="当前账户全部交易记录的手续费总和，包含未平仓记录。"
        detail={
          <>
            共 {points.length + stats.missing + stats.openCount} 笔交易 · {stats.openCount} 笔未平仓
          </>
        }
      />
      <Metric
        title="胜率"
        value={winRate === null ? '—' : (winRate * 100).toFixed(1) + '%'}
        help="按扣费后盈亏计算，盈利笔数除以盈利与亏损笔数之和，保本单不计入。"
        detail={
          <>
            {stats.wins} 胜 / {stats.flat} 保本 / {stats.losses} 负
          </>
        }
      />
      <Metric
        title="实际盈亏比"
        value={payoff === null ? '—' : payoff.toFixed(2) + ' : 1'}
        help="扣费后的平均盈利除以平均亏损的绝对值。盈利和亏损至少各有一笔时计算。"
        detail={
          <>
            均盈 {money(stats.averageWin)} / 均亏 {money(stats.averageLoss)}
          </>
        }
      />
      <Metric
        title="盈利因子"
        value={
          profitFactor === null ? '—' : profitFactor === Infinity ? '∞' : profitFactor.toFixed(2)
        }
        help="扣费后的盈利总额除以亏损总额的绝对值。只有盈利时显示 ∞。"
        detail={
          <>
            总盈 {money(stats.gains)} / 总亏 {money(stats.lossAmount)}
          </>
        }
      />
    </dl>
  )
}

export default function TradeAnalysis({ account }: { account: Account }) {
  const query = useQuery(tradesQuery(account.id))
  const stats = useMemo(() => analyzeTrades(query.data ?? []), [query.data])
  if (query.isPending) return <Loading />
  if (query.error) return <ErrorNotice error={query.error} retry={() => void query.refetch()} />
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pb-1 tabular-nums [scrollbar-width:thin]">
      <Overview stats={stats} />
      {stats.missing > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
          {stats.missing}{' '}
          笔已平仓记录未填写操作盈亏，仅计入手续费和交易笔数。可在交易记录中补录或批量校准。
        </p>
      )}
      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)]">
        <ReturnChart stats={stats} />
        <TradingCalendar days={stats.days} capital={account.capital} />
      </div>
    </div>
  )
}
