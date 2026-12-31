import { useState } from 'react'
import { Button, Dialog, IconButton, Popover } from '@radix-ui/themes'
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Cross2Icon,
} from '@radix-ui/react-icons'
import { press } from '../FormDialog'
import { money, profitColor } from './format'
import { dailyReturn, returnOnInitialCapital, summarizeDays, type TradingDay } from './statistics'
import { calcTradeDay, shiftMonth, tradingWeeks } from './trade-day'

function MonthPicker({ month, onSelect }: { month: string; onSelect: (month: string) => void }) {
  const [year, setYear] = useState(month.slice(0, 4))
  return (
    <div className="flex items-center gap-1">
      <IconButton
        aria-label="上个月"
        variant="ghost"
        color="gray"
        className={press}
        onClick={() => onSelect(shiftMonth(month, -1))}
      >
        <ChevronLeftIcon />
      </IconButton>
      <Popover.Root
        onOpenChange={(open) => {
          if (open) setYear(month.slice(0, 4))
        }}
      >
        <Popover.Trigger>
          <Button variant="surface" color="gray" size="2" className={press}>
            {month.slice(0, 4)} 年 {Number(month.slice(5))} 月 <ChevronDownIcon />
          </Button>
        </Popover.Trigger>
        <Popover.Content align="end" width="248px" size="1" aria-label="选择月份">
          <div className="mb-2 flex items-center justify-between px-2">
            <IconButton
              aria-label="上一年"
              color="gray"
              variant="ghost"
              className={press}
              onClick={() => setYear(String(Number(year) - 1))}
            >
              <ChevronLeftIcon />
            </IconButton>
            <strong className="text-sm">{year} 年</strong>
            <IconButton
              aria-label="下一年"
              color="gray"
              variant="ghost"
              className={press}
              onClick={() => setYear(String(Number(year) + 1))}
            >
              <ChevronRightIcon />
            </IconButton>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {Array.from({ length: 12 }, (_, i) => {
              const value = year + '-' + String(i + 1).padStart(2, '0')
              return (
                <Popover.Close key={value}>
                  <Button
                    color={month === value ? 'teal' : 'gray'}
                    variant={month === value ? 'solid' : 'soft'}
                    className={press}
                    onClick={() => onSelect(value)}
                  >
                    {i + 1} 月
                  </Button>
                </Popover.Close>
              )
            })}
          </div>
        </Popover.Content>
      </Popover.Root>
      <IconButton
        aria-label="下个月"
        variant="ghost"
        color="gray"
        className={press}
        onClick={() => onSelect(shiftMonth(month, 1))}
      >
        <ChevronRightIcon />
      </IconButton>
    </div>
  )
}

function DayDetails({ day, onClose }: { day: TradingDay; onClose: () => void }) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Content aria-label="交易日明细" maxWidth="580px" className="p-0!">
        <header className="flex items-center justify-between gap-3 px-5 py-4">
          <div>
            <Dialog.Title size="4" mb="1">
              {day.day} 交易明细
            </Dialog.Title>
            <Dialog.Description size="2" color="gray">
              {day.trades.length} 笔交易 · 净盈亏{' '}
              {money(day.missing === day.trades.length ? null : day.net, true)} 元
              {day.missing > 0 && ` · ${day.missing} 笔待补盈亏`}
            </Dialog.Description>
          </div>
          <Dialog.Close>
            <IconButton aria-label="关闭明细" variant="ghost" color="gray" className={press}>
              <Cross2Icon />
            </IconButton>
          </Dialog.Close>
        </header>
        <div className="max-h-[60dvh] overflow-auto">
          <table className="w-full text-right text-xs whitespace-nowrap tabular-nums [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-2">
            <thead className="sticky top-0 bg-slate-50 text-slate-500">
              <tr>
                <th className="text-left">合约</th>
                <th>平仓时间（北京）</th>
                <th>手续费</th>
                <th>净盈亏</th>
              </tr>
            </thead>
            <tbody>
              {day.trades.map(({ trade, time, net }) => (
                <tr key={trade.id} className="border-t border-slate-100">
                  <td className="text-left">
                    <strong>{trade.contract}</strong>
                    <div className="mt-0.5 text-slate-500">
                      #{trade.id} · {trade.direction === 'long' ? '多' : '空'} {trade.lots} 手
                    </div>
                  </td>
                  <td>{time}</td>
                  <td>{trade.fee.toFixed(2)}</td>
                  <td className={`font-semibold ${profitColor(net)}`}>{money(net, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  )
}

function DayCell({
  date,
  day,
  capital,
  onSelect,
}: {
  date: string
  day?: TradingDay
  capital: number | null
  onSelect: () => void
}) {
  const number = date.slice(-2)
  const rate = dailyReturn(day, capital)
  const rateText = rate === null ? '—' : `${rate > 0 ? '+' : ''}${rate.toFixed(2)}%`
  if (!day)
    return (
      <div className="flex min-h-20 flex-col justify-between gap-1 rounded-lg bg-slate-50 p-2 text-xs text-slate-400">
        <span>{number}</span>
        <span className="text-[11px]">{rateText}</span>
        <span className="text-[11px]">无平仓记录</span>
      </div>
    )
  const value = day.missing === day.trades.length ? null : day.net
  const tone = !value
    ? 'bg-slate-100 text-slate-700'
    : value > 0
      ? 'bg-red-50 text-red-800'
      : 'bg-green-50 text-green-800'
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`${date}，${day.trades.length} 笔交易，${value === null ? '盈亏待补' : '净盈亏 ' + money(value, true) + ' 元'}，收益率 ${rateText}`}
      className={`${press} ${tone} flex min-w-0 flex-col justify-between gap-1 rounded-lg p-2 text-left hover:ring-1 hover:ring-inset hover:ring-current/30 focus-visible:outline-2 focus-visible:outline-teal-700`}
    >
      <span className="text-xs">{number}</span>
      <span className="text-[13px] leading-tight font-semibold wrap-anywhere">
        {value === null ? '待补' : money(value, true)}
      </span>
      <span className="text-[11px] tabular-nums">{rateText}</span>
      <span className="text-[11px]">{day.trades.length} 笔交易</span>
    </button>
  )
}

export default function TradingCalendar({
  days,
  capital,
}: {
  days: Map<string, TradingDay>
  capital: number | null
}) {
  const latest = Array.from(days.keys()).at(-1)
  const [month, setMonth] = useState(() =>
    (latest ?? calcTradeDay(new Date().toISOString())).slice(0, 7),
  )
  const [selected, setSelected] = useState<string>()
  const detail = selected ? days.get(selected) : undefined
  const weeks = tradingWeeks(month)
  const monthDays = Array.from(days.values()).filter((day) => day.day.startsWith(month))
  const totals = summarizeDays(monthDays)
  const net = totals.count > totals.missing ? totals.net : null
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-xs">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <h2 className="font-semibold text-slate-950">交易日历</h2>
        <MonthPicker month={month} onSelect={setMonth} />
      </header>
      <div
        aria-live="polite"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-xs text-slate-500"
      >
        <span>
          本月净盈亏{' '}
          <strong className={`ml-1 text-sm ${profitColor(net)}`}>{money(net, true)} 元</strong>
        </span>
        <span className="h-3 w-px bg-slate-200" />
        <span>
          {monthDays.length} 个交易日 · {totals.count} 笔交易
        </span>
        {totals.missing > 0 && <span className="text-amber-700">{totals.missing} 笔待补盈亏</span>}
        <span className="w-full text-slate-400">
          收益率 = 对应净盈亏 ÷ 账户初始资金 · 周汇总只包含本月日期
          {capital == null || Number(capital) <= 0 ? ' · 请先在账户管理中设置初始资金' : ''}
          {totals.missing > 0 ? ' · 盈亏未填完整时不计算对应收益率' : ''}
        </span>
      </div>
      <div className="overflow-x-auto border-t border-slate-100 scrollbar-thin">
        <div className="grid min-w-137.5 grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,1.1fr)] gap-1.5 p-3 sm:p-4">
          {['周一', '周二', '周三', '周四', '周五', '周汇总'].map((day) => (
            <div key={day} className="pb-1 text-center text-xs font-medium text-slate-500">
              {day}
            </div>
          ))}
          {weeks.map((week, index) => {
            const summary = summarizeDays(
              week.flatMap((date) => (date && days.has(date) ? [days.get(date)!] : [])),
            )
            const total = summary.count > summary.missing ? summary.net : null
            const rate = returnOnInitialCapital(summary.net, summary.missing, capital)
            return (
              <div className="contents" key={index}>
                {week.map((date, i) =>
                  date ? (
                    <DayCell
                      key={date}
                      date={date}
                      day={days.get(date)}
                      capital={capital}
                      onSelect={() => setSelected(date)}
                    />
                  ) : (
                    <div key={i} />
                  ),
                )}
                <div className="flex min-h-20 flex-col items-center justify-center gap-1 border-l border-slate-200 px-1 text-center">
                  <span className={`text-[13px] font-semibold wrap-anywhere ${profitColor(total)}`}>
                    {money(total, true)}
                  </span>
                  <span className={`text-[11px] tabular-nums ${profitColor(rate)}`}>
                    {rate === null ? '—' : `${rate > 0 ? '+' : ''}${rate.toFixed(2)}%`}
                  </span>
                  <span className="text-[11px] text-slate-500">{summary.count} 笔交易</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {detail && <DayDetails day={detail} onClose={() => setSelected(undefined)} />}
    </section>
  )
}
