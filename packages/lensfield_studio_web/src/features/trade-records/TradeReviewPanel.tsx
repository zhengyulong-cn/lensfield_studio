import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Checkbox, Select, Spinner } from '@radix-ui/themes'
import { Cross2Icon, Pencil1Icon, ReaderIcon, ReloadIcon } from '@radix-ui/react-icons'
import { IconAction, interactive } from '../../components/chart-workspace/controls'
import type { ContractData } from '../../components/chart-workspace/types'
import { request } from '../../apis/request'
import type { KlineStats } from '../data-management/contracts'
import { accountsQuery, tradesQuery } from './api'
import { displayNumber, displayTime, selectedAccount, type Trade } from './model'
import { filterReviewContract, reviewSymbols, sortForReview } from './review'
import TradeDialog from './TradeDialog'
import TradeTags from './TradeTags'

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
  const [editor, setEditor] = useState<Trade | null>(null)
  const [currentContractOnly, setCurrentContractOnly] = useState(false)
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
  const visibleTrades = filterReviewContract(trades, selected, currentContractOnly, resolve)
  const failed = accounts.isError ? accounts : records.isError ? records : null
  async function refreshRecords() {
    const result = await records.refetch()
    const current = selected && result.data?.find((trade) => trade.id === selected.id)
    if (current) {
      const symbol = resolve(current.contract)
      if (symbol) onSelect(symbol, current)
    }
  }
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
          <span className="flex items-center gap-1">
            <IconAction
              label="刷新交易记录"
              onClick={() => void refreshRecords()}
              disabled={records.isFetching}
            >
              <ReloadIcon className={records.isFetching ? 'animate-spin' : undefined} />
            </IconAction>
            <IconAction label="收起记录复盘" onClick={onClose}>
              <Cross2Icon />
            </IconAction>
          </span>
        </div>
        <div className="flex flex-col gap-2">
          {account && (
            <Select.Root
              value={String(account.id)}
              onValueChange={(id) => {
                setAccountId(Number(id))
                setCurrentContractOnly(false)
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
          <label
            className={`flex min-h-8 items-center gap-2 rounded-md px-2 text-xs leading-5 transition-colors ${selected ? 'cursor-pointer text-slate-600 hover:bg-slate-50' : 'cursor-not-allowed text-slate-400'}`}
          >
            <Checkbox
              color="teal"
              size="1"
              checked={!!selected && currentContractOnly}
              disabled={!selected}
              onCheckedChange={(checked) => setCurrentContractOnly(checked === true)}
            />
            只显示当前选中合约
          </label>
        </div>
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
            <span>{visibleTrades.length} 笔</span>
          </div>
          <div
            key={account?.id}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]"
          >
            {visibleTrades.map((trade) => {
              const long = trade.direction === 'long'
              const profit = trade.profit ?? 0
              const symbol = resolve(trade.contract)
              return (
                <div
                  key={trade.id}
                  className={`border-b border-slate-100 ${
                    selected?.id === trade.id
                      ? 'border-l-2 border-l-teal-600 bg-teal-50/40'
                      : 'bg-white'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={selected?.id === trade.id}
                    disabled={!symbol}
                    className={`${interactive} block w-full space-y-2 px-3 py-3 text-left tabular-nums enabled:hover:bg-slate-50 aria-pressed:bg-transparent`}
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
                    {!!trade.tags?.length && <TradeTags tags={trade.tags} />}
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
                  {selected?.id === trade.id && symbol && account && (
                    <div className="border-t border-teal-100 px-3 pb-3 pt-2.5">
                      <div className="grid gap-2">
                        {(
                          [
                            ['开仓缘由', trade.open_reason],
                            ['平仓缘由', trade.close_reason],
                            ['操作反思', trade.reflection],
                          ] as const
                        ).map(([label, value]) => (
                          <div key={label} className="rounded-md bg-white/80 px-2.5 py-2 shadow-xs">
                            <div className="mb-0.5 text-[11px] font-medium tracking-wide text-slate-500">
                              {label}
                            </div>
                            <div className="whitespace-pre-wrap wrap-anywhere text-xs leading-5 text-slate-700">
                              {value?.trim() ? value : '—'}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="mt-2 flex justify-end">
                        <Button
                          size="1"
                          variant="soft"
                          color="teal"
                          className={interactive}
                          onClick={() => setEditor(trade)}
                        >
                          <Pencil1Icon />
                          编辑记录
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
      {editor && account && (
        <TradeDialog
          account={account}
          trade={editor}
          lockContract
          onClose={(saved) => {
            setEditor(null)
            if (saved) {
              const symbol = resolve(saved.contract)
              if (symbol) onSelect(symbol, saved)
            }
          }}
        />
      )}
    </aside>
  )
}
