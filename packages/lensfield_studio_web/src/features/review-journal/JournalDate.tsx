import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, IconButton, Popover } from '@radix-ui/themes'
import {
  CalendarIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from '@radix-ui/react-icons'
import { request } from '../../apis/request'
import { shiftMonth } from '../trade-records/analysis/trade-day'
import { press } from '../trade-records/FormDialog'
import { currentTradeDay, moveDate } from './model'

type Props = { day: string; onChange: (day: string) => void }

function Calendar({ day, onChange }: Props) {
  const [month, setMonth] = useState(day.slice(0, 7))
  const dates = useQuery({
    queryKey: ['review-journals', 'dates'],
    queryFn: ({ signal }) => request<string[]>('/review-journals', { signal }),
  })
  const saved = new Set(dates.data)
  const first = month + '-01'
  const start = (new Date(first).getUTCDay() + 6) % 7
  return (
    <div className="w-64">
      <div className="mb-3 flex items-center justify-between">
        <IconButton
          aria-label="上个月"
          size="1"
          variant="ghost"
          color="gray"
          className={press}
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeftIcon />
        </IconButton>
        <strong className="text-sm">{month.replace('-', ' 年 ')} 月</strong>
        <IconButton
          aria-label="下个月"
          size="1"
          variant="ghost"
          color="gray"
          className={press}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRightIcon />
        </IconButton>
      </div>
      <div className="grid grid-cols-7 text-center text-xs tabular-nums">
        {Array.from('一二三四五六日', (name) => (
          <span key={name} className="pb-1 text-slate-500">
            {name}
          </span>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const date = moveDate(first, i - start)
          const hasEntry = saved.has(date)
          return (
            <button
              key={date}
              type="button"
              aria-label={date + (hasEntry ? ' 已记录' : '')}
              aria-pressed={day === date}
              onClick={() => onChange(date)}
              className={`${press} relative h-8 rounded-md text-xs! hover:bg-slate-100 focus-visible:outline-teal-700 aria-pressed:bg-teal-700 aria-pressed:text-white ${date.startsWith(month) ? 'text-slate-800' : 'text-slate-400'}`}
            >
              {Number(date.slice(-2))}
              {hasEntry && (
                <span
                  className={`absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full ${day === date ? 'bg-white' : 'bg-teal-600'}`}
                />
              )}
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2">
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <span className="size-1.5 rounded-full bg-teal-600" />
          已有日志
        </span>
        <Button
          size="1"
          variant="ghost"
          color="teal"
          className={press}
          onClick={() => onChange(currentTradeDay())}
        >
          当前交易日
        </Button>
      </div>
    </div>
  )
}

export default function JournalDate(props: Props) {
  const { day, onChange } = props
  const [open, setOpen] = useState(false)
  return (
    <div className="flex items-center gap-1">
      <IconButton
        aria-label="前一天"
        size="2"
        variant="ghost"
        color="gray"
        className={press}
        onClick={() => onChange(moveDate(day, -1))}
      >
        <ChevronLeftIcon />
      </IconButton>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger>
          <Button
            variant="ghost"
            color="gray"
            className={`${press} mx-1! text-slate-800! tabular-nums`}
          >
            <CalendarIcon className="text-slate-500" />
            {day}{' '}
            <span className="hidden text-slate-500 sm:inline">
              周{'日一二三四五六'[new Date(day).getUTCDay()]}
            </span>
            <ChevronDownIcon />
          </Button>
        </Popover.Trigger>
        <Popover.Content size="2" align="start">
          <Calendar
            {...props}
            onChange={(next) => {
              setOpen(false)
              onChange(next)
            }}
          />
        </Popover.Content>
      </Popover.Root>
      <IconButton
        aria-label="后一天"
        size="2"
        variant="ghost"
        color="gray"
        className={press}
        onClick={() => onChange(moveDate(day, 1))}
      >
        <ChevronRightIcon />
      </IconButton>
    </div>
  )
}
