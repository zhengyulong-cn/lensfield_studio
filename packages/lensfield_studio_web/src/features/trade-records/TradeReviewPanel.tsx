import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Select, Spinner } from '@radix-ui/themes'
import { Cross2Icon, ReaderIcon } from '@radix-ui/react-icons'
import { IconAction, interactive } from '../../components/chart-workspace/controls'
import type { ContractData } from '../../components/chart-workspace/types'
import { request } from '../../apis/request'
import type { KlineStats } from '../data-management/contracts'
import { accountsQuery, tradesQuery } from './api'
import { displayNumber, displayTime, selectedAccount, type Trade } from './model'
import { reviewSymbols, sortForReview } from './review'

type Props = {
  contracts: ContractData
  selected?: Trade
  onSelect: (symbol: string, trade: Trade) => void
  onClear: () => void
  onClose: () => void
}

function Execution({
  label,
  time,
  price,
}: {
  label: string
  time: string | null
  price: number | null
}) {
  return (
    <span
      className="flex items-center gap-2 text-xs text-slate-500"
      title={time ? displayTime(time) : undefined}
    >
      <span>{label}</span>
      {time ? (
        <>
          <time dateTime={time}>{displayTime(time)}</time>
          <span className="ml-auto font-medium text-slate-700">{displayNumber(price)}</span>
        </>
      ) : (
        '未平仓'
      )}
    </span>
  )
}

export default function TradeReviewPanel({
  contracts,
  selected,
  onSelect,
  onClear,
  onClose,
}: Props) {
  const [accountId, setAccountId] = useState(selected?.account_id)
  const accounts = useQuery(accountsQuery)
  const account = selectedAccount(accounts.data ?? [], accountId)
  const records = useQuery({ ...tradesQuery(account?.id ?? 0), enabled: !!account })
  const stored = useQuery({
    queryKey: ['market-data', 'contracts'],
    queryFn: ({ signal }) => request<KlineStats[]>('/market-data/contracts', { signal }),
  })
  const resolve = useMemo(
    () => reviewSymbols(contracts.items, stored.data ?? []),
    [contracts.items, stored.data],
  )
  const trades = useMemo(() => sortForReview(records.data ?? []), [records.data])
  const failed = accounts.isError ? accounts : records.isError ? records : null
  return (
    <aside
      aria-label="记录复盘"
      className="absolute inset-y-0 right-11 z-10 flex w-[min(19rem,calc(100%-2.75rem))] flex-col border-l border-slate-200 bg-white shadow-lg shadow-slate-900/5 md:static md:shrink-0 md:shadow-none"
    >
      <header className="shrink-0 space-y-2 border-b border-slate-200 px-3 py-2.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ReaderIcon className="text-teal-700" />
            记录复盘
          </h2>
          <IconAction label="收起记录复盘" onClick={onClose}>
            <Cross2Icon />
          </IconAction>
        </div>
        {account && (
          <Select.Root
            value={String(account.id)}
            onValueChange={(id) => {
              setAccountId(Number(id))
              onClear()
            }}
          >
            <Select.Trigger aria-label="复盘账户" className="w-full! cursor-pointer!" />
            <Select.Content position="popper" color="teal">
              {accounts.data?.map((item) => (
                <Select.Item key={item.id} value={String(item.id)}>
                  <span className="block max-w-60 truncate">
                    {item.name} · {item.account}
                    {item.is_default ? ' · 默认' : ''}
                  </span>
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        )}
      </header>
      {failed ? (
        <div role="alert" className="space-y-3 p-5 text-center text-sm text-slate-500">
          <p>{failed.error?.message}</p>
          <Button color="teal" variant="soft" onClick={() => void failed.refetch()}>
            重试
          </Button>
        </div>
      ) : accounts.isPending || (account && records.isPending) ? (
        <div role="status" className="flex justify-center p-6">
          <Spinner />
        </div>
      ) : !trades.length ? (
        <p className="px-3 py-8 text-center text-sm text-slate-500">
          {account ? '当前账户暂无交易记录' : '请先在交易记录页添加账户'}
        </p>
      ) : (
        <>
          <div className="flex justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-500">
            <span>平仓时间倒序</span>
            <span>{trades.length} 笔</span>
          </div>
          <div
            key={account?.id}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]"
          >
            {trades.map((trade) => {
              const long = trade.direction === 'long'
              const profit = trade.profit ?? 0
              const symbol = resolve(trade.contract)
              return (
                <button
                  key={trade.id}
                  type="button"
                  aria-pressed={selected?.id === trade.id}
                  disabled={!symbol}
                  className={`${interactive} block w-full space-y-1.5 border-b border-slate-100 px-3 py-3 text-left tabular-nums enabled:hover:bg-slate-50 aria-pressed:bg-teal-50 aria-pressed:shadow-[inset_3px_0_0_#0f766e] aria-pressed:enabled:hover:bg-teal-50`}
                  onClick={() => {
                    if (!symbol) return
                    onSelect(symbol, trade)
                    if (window.matchMedia('(max-width: 767px)').matches) onClose()
                  }}
                >
                  <span className="flex items-center gap-2 text-xs">
                    <strong
                      className="truncate font-mono text-sm text-slate-900"
                      title={trade.contract}
                    >
                      {trade.contract}
                    </strong>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-medium ${long ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}
                    >
                      {long ? '多' : '空'} {trade.lots} 手
                    </span>
                    <span
                      className={`ml-auto text-[13px] font-semibold ${profit > 0 ? 'text-red-600' : profit < 0 ? 'text-green-700' : 'text-slate-500'}`}
                    >
                      {profit > 0 ? '+' : ''}
                      {displayNumber(trade.profit)}
                    </span>
                  </span>
                  <Execution label="开" time={trade.open_time} price={trade.open_price} />
                  <Execution label="平" time={trade.close_time} price={trade.close_price} />
                  {selected?.id === trade.id && (
                    <span className="block space-y-2 border-t border-teal-200/70 pt-2">
                      {(
                        [
                          ['开仓缘由', trade.open_reason],
                          ['平仓缘由', trade.close_reason],
                          ['操作反思', trade.reflection],
                        ] as const
                      ).map(([label, value]) => (
                        <span key={label} className="block text-xs leading-5">
                          <span className="block font-medium text-slate-500">{label}</span>
                          <span className="block whitespace-pre-wrap wrap-anywhere text-slate-700">
                            {value?.trim() ? value : '—'}
                          </span>
                        </span>
                      ))}
                    </span>
                  )}
                  {!symbol && (
                    <span className="block text-xs text-amber-800">
                      {stored.isPending || contracts.pending
                        ? '正在匹配合约…'
                        : symbol === null
                          ? '存在同名合约，请在记录中补充交易所'
                          : '未找到合约，请核对代码或同步行情'}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </>
      )}
    </aside>
  )
}
