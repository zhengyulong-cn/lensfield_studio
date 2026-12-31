import { useQuery } from '@tanstack/react-query'
import AccountWorkspace, { ErrorNotice, Loading } from '../features/trade-records/AccountWorkspace'
import type { Account } from '../features/trade-records/model'
import { request } from '../apis/request'

type SizingRow = {
  exchange: string
  contract: string
  name: string | null
  price_tick: number | null
  tick_value: number | null
  price: number | null
  lots: number | null
  tick_pnl: number | null
}

const money = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const amount = (value: number | null) => (value == null ? '-' : money.format(value))
const columns = [
  '交易所',
  '合约名称',
  '合约代码',
  '合约价格',
  '最小变动单位',
  '一手最小波动',
  '1%映射开仓手数',
  '1跳波动',
]

function SizingTable({ account }: { account: Account }) {
  const query = useQuery({
    queryKey: ['opening-lots', account.id, account.capital, account.volatility_ratio],
    queryFn: ({ signal }) =>
      request<SizingRow[]>(`/accounts/${account.id}/opening-lots`, { signal }),
    refetchInterval: 60_000,
  })
  const configured = account.capital != null && account.volatility_ratio != null
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">自选合约</h2>
        <span className="text-xs text-slate-600">
          {configured
            ? `1%波动仓位 ${account.volatility_ratio}% · 按最近 5 分钟收盘价估算`
            : '请在账户管理中填写账户初始资金和 1%波动仓位'}
        </span>
      </header>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorNotice error={query.error} retry={() => void query.refetch()} />
      ) : !query.data.length ? (
        <p className="m-auto p-6 text-sm text-slate-500">自选列表暂无合约</p>
      ) : (
        <div className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain [scrollbar-width:thin]">
          <table
            aria-label="自选合约开仓手数"
            className="w-full min-w-[860px] border-separate border-spacing-0 whitespace-nowrap text-sm tabular-nums"
          >
            <thead className="sticky top-0 z-10 bg-slate-50">
              <tr>
                {columns.map((name, i) => (
                  <th
                    key={name}
                    scope="col"
                    className={`border-b border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-600 ${i < 3 ? 'text-left' : 'text-right'}`}
                  >
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-right [&_td]:border-b [&_td]:border-slate-100 [&_td]:px-4 [&_td]:py-2.5">
              {query.data.map((row) => (
                <tr key={`${row.exchange}.${row.contract}`} className="hover:bg-slate-50/70">
                  <td className="text-left text-slate-500">{row.exchange}</td>
                  <td className="text-left">{row.name || '-'}</td>
                  <td className="text-left font-medium">{row.contract}</td>
                  <td>{amount(row.price)}</td>
                  <td>{amount(row.price_tick)}</td>
                  <td>{amount(row.tick_value)}</td>
                  <td className="font-semibold">
                    {row.lots == null ? '-' : row.lots.toFixed(1)}
                  </td>
                  <td>{amount(row.tick_pnl)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default function OpeningLots() {
  return <AccountWorkspace title="开仓手数" content={SizingTable} />
}
