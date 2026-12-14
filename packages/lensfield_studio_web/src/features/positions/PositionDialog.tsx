import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Checkbox, SegmentedControl, Select, Switch, TextField } from '@radix-ui/themes'
import { SpeakerLoudIcon } from '@radix-ui/react-icons'
import { saveJson } from '../../apis/request'
import { contractKey, contractRef } from '../../components/chart-workspace/watchlists'
import FormDialog, { label } from '../trade-records/FormDialog'
import {
  beijingNow,
  conditionLabels,
  isMonitoring,
  money,
  type Condition,
  type Position,
  type PositionInput,
} from './model'
import { positionsQuery } from './api'
import { playAlert } from './sound'

const kinds = Object.keys(conditionLabels) as Condition[]
type Props = { symbols: string[]; symbol: string; position?: Position; onClose: () => void }

function PriceInput({ name, price }: { name: string; price?: number }) {
  return (
    <TextField.Root
      name={name}
      type="number"
      required
      min="0.01"
      step="0.01"
      placeholder="0.00"
      defaultValue={price == null ? '' : money(price)}
      onBlur={(event) => {
        const input = event.currentTarget
        if (input.value && input.validity.valid) input.value = money(input.valueAsNumber)
      }}
    />
  )
}

export default function PositionDialog({ symbols, symbol, position: p, onClose }: Props) {
  const client = useQueryClient()
  const [selected, setSelected] = useState(() =>
    p ? contractKey(p) : symbols.includes(symbol) ? symbol : symbols[0],
  )
  const [direction, setDirection] = useState(p?.direction ?? 'long')
  const [frequency, setFrequency] = useState(p?.frequency ?? 'once')
  const [days, setDays] = useState(p?.days ?? 7)
  const [enabled, setEnabled] = useState(() => (p ? isMonitoring(p, Date.now()) : true))
  const [conditions, setConditions] = useState(p?.conditions ?? kinds)
  const [popup, setPopup] = useState(p?.popup ?? true)
  const [sound, setSound] = useState(p?.sound ?? false)
  const [time] = useState(() => p?.open_time ?? beijingNow())
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      if (!conditions.length) throw new Error('请至少选择一个监控条件')
      if (!popup && !sound) throw new Error('请至少选择一种通知方式')
      const open_time = String(form.get('open_time'))
      if (open_time > beijingNow()) throw new Error('开仓时间不能晚于现在')
      const body: PositionInput = {
        ...contractRef(selected),
        direction,
        lots: Number(form.get('lots')),
        open_time,
        cost: Number(form.get('cost')),
        stop_price: Number(form.get('stop_price')),
        enabled,
        conditions,
        days,
        frequency,
        popup,
        sound,
      }
      await saveJson(p ? '/positions/' + p.id : '/positions', p ? 'PUT' : 'POST', body)
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: positionsQuery.queryKey })
      onClose()
    },
  })
  const long = direction === 'long'
  return (
    <FormDialog
      title={p ? '编辑持仓' : '新增持仓'}
      description="手动记录持仓，仅用于提醒。时间均为北京时间。"
      pending={save.isPending}
      error={save.error}
      onSubmit={save.mutate}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          自选合约
          <Select.Root value={selected} onValueChange={setSelected} disabled={!!p}>
            <Select.Trigger aria-label="持仓合约" className="w-full!" />
            <Select.Content position="popper" color="teal">
              {(p ? [selected] : symbols).map((key) => {
                const ref = contractRef(key)
                return (
                  <Select.Item key={key} value={key}>
                    {ref.contract} · {ref.exchange}
                  </Select.Item>
                )
              })}
            </Select.Content>
          </Select.Root>
        </label>
        <div className={label}>
          方向
          <SegmentedControl.Root
            aria-label="方向"
            value={direction}
            onValueChange={(v) => setDirection(v === 'short' ? 'short' : 'long')}
          >
            <SegmentedControl.Item value="long" className="text-red-600!">
              多单
            </SegmentedControl.Item>
            <SegmentedControl.Item value="short" className="text-emerald-700!">
              空单
            </SegmentedControl.Item>
          </SegmentedControl.Root>
        </div>
      </div>
      <div className="grid grid-cols-[1fr_2.3fr] gap-3">
        <label className={label}>
          手数
          <TextField.Root
            type="number"
            name="lots"
            min="1"
            max="2147483647"
            step="1"
            required
            defaultValue={p?.lots ?? 1}
          />
        </label>
        <label className={label}>
          开仓时间
          <TextField.Root
            type="datetime-local"
            name="open_time"
            required
            step="1"
            defaultValue={time}
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          成本价
          <PriceInput name="cost" price={p?.cost} />
        </label>
        <label className={label}>
          止损价
          <PriceInput name="stop_price" price={p?.stop_price} />
        </label>
      </div>
      <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-sm font-semibold">
        监控条件
        <label className="flex items-center gap-2 text-xs font-medium">
          开启监控
          <Switch color="teal" size="1" checked={enabled} onCheckedChange={setEnabled} />
        </label>
      </div>
      <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-[13px]">
        {kinds.map((kind) => (
          <label key={kind} className="flex items-center gap-2">
            <Checkbox
              color="teal"
              checked={conditions.includes(kind)}
              onCheckedChange={(checked) =>
                setConditions((old) =>
                  checked === true ? [...old, kind] : old.filter((k) => k !== kind),
                )
              }
            />
            {kind === 'stop'
              ? long
                ? '最新价 ≤ 止损价'
                : '最新价 ≥ 止损价'
              : kind === 'candle'
                ? long
                  ? '30F 阴包阳或滞涨'
                  : '30F 阳包阴或滞跌'
                : long
                  ? '5F 空头结构或多头受阻'
                  : '5F 多头结构或空头受阻'}
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          有效期
          <Select.Root
            value={String(days)}
            onValueChange={(v) => setDays(Number(v) as PositionInput['days'])}
          >
            <Select.Trigger aria-label="有效期" />
            <Select.Content color="teal">
              {[3, 7, 14].map((n) => (
                <Select.Item key={n} value={String(n)}>
                  {n} 天
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        </label>
        <label className={label}>
          触发频率
          <Select.Root
            value={frequency}
            onValueChange={(v) => setFrequency(v === 'once' ? 'once' : 'repeat')}
          >
            <Select.Trigger aria-label="触发频率" />
            <Select.Content color="teal">
              <Select.Item value="once">仅触发一次</Select.Item>
              <Select.Item value="repeat">反复触发</Select.Item>
            </Select.Content>
          </Select.Root>
        </label>
      </div>
      <p className="text-xs leading-5 text-slate-500">
        保存或重启监控后重新计时。
        {frequency === 'once'
          ? '任一条件触发后关闭整笔监控。'
          : '同一条件每根 K 线最多提醒一次，止损按 5 分钟去重。'}
      </p>
      <div className="flex items-center gap-4 text-[13px]">
        <span className="font-medium">通知方式</span>
        <label className="flex items-center gap-1.5">
          <Checkbox color="teal" checked={popup} onCheckedChange={(v) => setPopup(v === true)} />
          消息弹窗
        </label>
        <label className="flex items-center gap-1.5">
          <Checkbox color="teal" checked={sound} onCheckedChange={(v) => setSound(v === true)} />
          声音
        </label>
        <Button type="button" color="teal" variant="ghost" size="1" onClick={playAlert}>
          <SpeakerLoudIcon />
          试听
        </Button>
      </div>
    </FormDialog>
  )
}
