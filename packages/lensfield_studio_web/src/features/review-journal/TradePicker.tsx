import { useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { Button, Checkbox, Dialog, Select, Spinner, TextField } from '@radix-ui/themes'
import { Link2Icon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import { accountsQuery, tradesQuery } from '../trade-records/api'
import { displayNumber, displayTime } from '../trade-records/model'
import { press } from '../trade-records/FormDialog'
import { belongsToDay, type LinkedTrade } from './model'

type Props = {
  day: string
  trades: LinkedTrade[]
  onChange: (trades: LinkedTrade[]) => void
}

function Selection({ day, trades, onChange }: Props) {
  const [selected, setSelected] = useState(() => new Map(trades.map((row) => [row.id, row])))
  const [accountId, setAccountId] = useState('all')
  const [term, setTerm] = useState('')
  const [daily, setDaily] = useState(true)
  const accounts = useQuery(accountsQuery)
  const list = accounts.data ?? []
  const queries = useQueries({ queries: list.map(({ id }) => tradesQuery(id)) })
  const loading = accounts.isPending || queries.some((query) => query.isPending)
  const failed = accounts.isError ? accounts : queries.find((query) => query.isError)
  const search = term.trim().toLowerCase()
  const rows = list
    .flatMap((account, index) => {
      if (accountId !== 'all' && accountId !== String(account.id)) return []
      return (queries[index].data ?? [])
        .filter(
          (trade) =>
            (!daily || belongsToDay(trade, day)) &&
            (!search ||
              trade.contract.toLowerCase().includes(search) ||
              String(trade.id) === search),
        )
        .map((row) => ({ ...row, account_name: account.name, account: account.account }))
    })
    .sort((a, b) => b.open_time.localeCompare(a.open_time) || b.id - a.id)
  const count = rows.filter((row) => selected.has(row.id)).length
  function toggle(items: LinkedTrade[], checked: boolean) {
    const next = new Map(selected)
    for (const item of items) {
      if (checked) next.set(item.id, item)
      else next.delete(item.id)
    }
    setSelected(next)
  }

  return (
    <>
      <div>
        <Dialog.Title size="4" mb="1">
          关联交易记录
        </Dialog.Title>
        <Dialog.Description size="2" color="gray">
          {day} · 可跨账户选择，取消勾选仅解除日志关联。
        </Dialog.Description>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Select.Root value={accountId} onValueChange={setAccountId}>
          <Select.Trigger aria-label="筛选交易账户" className="max-w-56! cursor-pointer!" />
          <Select.Content color="teal" position="popper">
            <Select.Item value="all">全部账户</Select.Item>
            {list.map((a) => (
              <Select.Item key={a.id} value={String(a.id)}>
                {a.name} · {a.account}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <TextField.Root
          color="teal"
          className="min-w-36 flex-1"
          placeholder="搜索合约代码或记录 ID"
          aria-label="搜索合约代码或记录 ID"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        >
          <TextField.Slot>
            <MagnifyingGlassIcon />
          </TextField.Slot>
        </TextField.Root>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
          <Checkbox color="teal" checked={daily} onCheckedChange={(v) => setDaily(v === true)} />
          仅当日开仓或平仓
        </label>
      </div>
      {failed && (
        <div role="alert" className="flex items-center gap-2 text-sm text-red-700">
          {failed.error?.message}
          <Button variant="soft" color="gray" size="1" onClick={() => void failed.refetch()}>
            重试
          </Button>
        </div>
      )}
      <div className="min-h-0 min-w-0 overflow-auto rounded-lg border border-slate-200">
        <div className="divide-y divide-slate-100 text-xs text-slate-600 tabular-nums md:min-w-[710px]">
          <label className="sticky top-0 z-10 grid cursor-pointer grid-cols-[20px_1fr_1fr] items-center gap-3 bg-slate-50 px-3 py-2.5 md:grid-cols-[20px_1fr_1fr_1.2fr_1.2fr_80px]">
            <Checkbox
              color="teal"
              aria-label="全选当前结果"
              disabled={!rows.length || loading}
              checked={count === 0 ? false : count === rows.length ? true : 'indeterminate'}
              onCheckedChange={(v) => toggle(rows, v === true)}
            />
            <span>账户</span>
            <span>合约 / 方向</span>
            <span className="hidden md:block">开仓</span>
            <span className="hidden md:block">平仓</span>
            <span className="hidden text-right md:block">操作盈亏</span>
          </label>
          {rows.map((row) => (
            <label
              key={row.id}
              className="grid cursor-pointer grid-cols-[20px_1fr_1fr] items-center gap-x-3 px-3 py-2.5 leading-5 hover:bg-slate-50 has-[[data-state=checked]]:bg-teal-50 md:grid-cols-[20px_1fr_1fr_1.2fr_1.2fr_80px]"
            >
              <Checkbox
                aria-label={`关联交易 #${row.id}`}
                color="teal"
                checked={selected.has(row.id)}
                onCheckedChange={(v) => toggle([row], v === true)}
              />
              <span className="truncate" title={row.account_name}>
                {row.account_name}
                <br />
                {row.account}
              </span>
              <span className="truncate">
                <strong>{row.contract}</strong>
                <br />#{row.id} · {row.direction === 'long' ? '多' : '空'} {row.lots} 手
              </span>
              <span className="max-md:col-span-2 max-md:col-start-2">
                <span className="md:hidden">开仓 </span>
                {displayTime(row.open_time)}
                <br className="max-md:hidden" /> {displayNumber(row.open_price)}
              </span>
              <span className="max-md:col-span-2 max-md:col-start-2">
                {row.close_time ? (
                  <>
                    <span className="md:hidden">平仓 </span>
                    {displayTime(row.close_time)}
                    <br className="max-md:hidden" /> {displayNumber(row.close_price)}
                  </>
                ) : (
                  '未平仓'
                )}
              </span>
              <span className="max-md:col-span-2 max-md:col-start-2 md:text-right">
                <span className="md:hidden">操作盈亏 </span>
                {displayNumber(row.profit)}
              </span>
            </label>
          ))}
        </div>
        {loading ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : (
          !rows.length &&
          !failed && (
            <p className="py-10 text-center text-sm text-slate-500">
              {daily ? '当日没有匹配的交易，可取消日期限制查看其他记录。' : '没有匹配的交易记录'}
            </p>
          )
        )}
      </div>
      <div className="flex items-center justify-end gap-3">
        <span className="mr-auto text-sm text-slate-500">已选 {selected.size} 笔</span>
        <Dialog.Close>
          <Button variant="soft" color="gray" className={press}>
            取消
          </Button>
        </Dialog.Close>
        <Dialog.Close>
          <Button color="teal" className={press} onClick={() => onChange([...selected.values()])}>
            确认关联
          </Button>
        </Dialog.Close>
      </div>
    </>
  )
}

export default function TradePicker(props: Props & { disabled: boolean }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger>
        <Button size="2" variant="soft" color="teal" disabled={props.disabled} className={press}>
          <Link2Icon />
          关联交易记录
        </Button>
      </Dialog.Trigger>
      <Dialog.Content
        maxWidth="min(880px, calc(100vw - 32px))"
        className="flex! max-h-[85dvh]! min-w-0! flex-col gap-4 overflow-hidden! max-sm:p-4!"
      >
        <Selection {...props} />
      </Dialog.Content>
    </Dialog.Root>
  )
}
