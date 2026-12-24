import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Select, SegmentedControl, TextField } from '@radix-ui/themes'
import { saveJson } from '../../apis/request'
import {
  contractKey,
  contractLabel,
  contractRef,
} from '../../components/chart-workspace/watchlists'
import { conditions, frequencies, periods, rulesKey, source, type Rule } from './model'
import { subscribeQuotes } from '../chart-data/workspaceData'

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: Record<string, string>
  onChange: (value: string) => void
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <span>{label}</span>
      <Select.Root value={value} onValueChange={onChange}>
        <Select.Trigger aria-label={label} className="w-full! cursor-pointer!" />
        <Select.Content color="teal" position="popper">
          {Object.entries(options).map(([key, name]) => (
            <Select.Item key={key} value={key}>
              {name}
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
    </div>
  )
}

function Amount({
  name,
  label,
  value,
  defaultValue,
  onChange,
}: {
  name: string
  label: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
}) {
  return (
    <label className="grid min-w-0 gap-1.5">
      {label}
      <TextField.Root
        name={name}
        value={value}
        defaultValue={defaultValue}
        onChange={onChange ? (event) => onChange(event.target.value) : undefined}
        color="teal"
        type="number"
        step="0.01"
        min="0.01"
        required
        placeholder="0.00"
      />
    </label>
  )
}

function PositionCost({ symbol, latestPrice }: { symbol: string; latestPrice: number | null }) {
  const [cost, setCost] = useState(() => latestPrice?.toFixed(2))
  useEffect(() => {
    if (cost !== undefined) return
    return subscribeQuotes([symbol], (_, quote) => {
      setCost((previous) => previous ?? quote.price.toFixed(2))
    })
  }, [symbol, cost])
  return <Amount label="成本价" name="cost" value={cost ?? ''} onChange={setCost} />
}

export default function RuleForm({
  rule,
  symbol,
  latestPrice,
  symbols,
  position,
  onClose,
}: {
  rule?: Rule
  symbol: string
  latestPrice: number | null
  symbols: string[]
  position: boolean
  onClose: () => void
}) {
  const client = useQueryClient()
  const original = rule && contractKey(rule)
  const [target, setTarget] = useState(original || symbol || symbols[0])
  const [kind, setKind] = useState<string>(rule?.kind ?? 'price_up')
  const [period, setPeriod] = useState(String(rule?.config.period ?? 300))
  const [direction, setDirection] = useState<string>(rule?.config.direction ?? 'long')
  const [frequency, setFrequency] = useState<string>(rule?.frequency ?? 'once')
  const [days, setDays] = useState(String(rule?.days ?? 3))
  const saved = target === original ? rule : undefined
  const priceRule = kind.startsWith('price_')
  const channelRule = kind.startsWith('channel_')
  const save = useMutation({
    mutationFn: (body: object) =>
      rule ? saveJson('/alerts/' + rule.id, 'PUT', body) : saveJson('/alerts', 'POST', body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: rulesKey })
      onClose()
    },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    save.mutate({
      ...contractRef(target),
      days: Number(days),
      ...(position
        ? {
            kind: 'position',
            config: { direction, cost: data.get('cost'), stop_price: data.get('price') },
          }
        : {
            kind,
            frequency,
            config: priceRule
              ? { price: data.get('price') }
              : channelRule
                ? { lower_price: data.get('lower_price'), upper_price: data.get('upper_price') }
                : { period: Number(period) },
          }),
    })
  }
  const choices = Object.fromEntries(
    [...new Set([original ?? target, target, ...symbols])].map((code) => {
      const ref = contractRef(code)
      return [code, ref.exchange + ' · ' + contractLabel(code)]
    }),
  )
  return (
    <form onSubmit={submit} className="rounded-xl border border-teal-200 bg-white p-3 shadow-xs">
      <fieldset disabled={save.isPending} className="grid min-w-0 gap-3 text-xs text-slate-600">
        {rule && (
          <legend className="mb-3 text-sm font-semibold text-slate-900">
            编辑{source(rule.kind)} #{rule.id}
          </legend>
        )}
        <Choice label="监控合约" value={target} options={choices} onChange={setTarget} />
        {position ? (
          <>
            <SegmentedControl.Root
              aria-label="开仓方向"
              value={direction}
              onValueChange={setDirection}
            >
              <SegmentedControl.Item value="long">多头</SegmentedControl.Item>
              <SegmentedControl.Item value="short">空头</SegmentedControl.Item>
            </SegmentedControl.Root>
            <div key={target} className="grid grid-cols-2 gap-2">
              <PositionCost
                symbol={target}
                latestPrice={
                  saved?.config.cost
                    ? Number(saved.config.cost)
                    : target === symbol
                      ? latestPrice
                      : null
                }
              />
              <Amount label="止损价" name="price" defaultValue={saved?.config.stop_price} />
            </div>
            <div className="rounded-md bg-slate-50 px-2.5 py-2 leading-5">
              价格{direction === 'long' ? '下穿' : '上穿'}止损价 · 5F、30F{' '}
              {direction === 'long' ? '阴包阳 / 滞涨' : '阳包阴 / 滞跌'}
              <br />
              每根 K 线各提醒一次，止损按 5F 去重
            </div>
          </>
        ) : (
          <>
            <Choice label="预警条件" value={kind} options={conditions} onChange={setKind} />
            {priceRule ? (
              <Amount
                key={target}
                label="目标价格"
                name="price"
                defaultValue={saved?.config.price}
              />
            ) : channelRule ? (
              <div key={target} className="grid grid-cols-2 gap-2">
                <Amount
                  label="通道上轨"
                  name="upper_price"
                  defaultValue={saved?.config.upper_price}
                />
                <Amount
                  label="通道下轨"
                  name="lower_price"
                  defaultValue={saved?.config.lower_price}
                />
              </div>
            ) : (
              <Choice
                label={kind.startsWith('macd') ? '周期 · MACD (4, 20, 12)' : '周期'}
                value={period}
                options={periods}
                onChange={setPeriod}
              />
            )}
          </>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] items-end gap-2">
          {position ? (
            <span className="self-center">
              提醒频率
              <br />
              每根 K 线一次
            </span>
          ) : (
            <Choice
              label="提醒频率"
              value={frequency}
              options={frequencies}
              onChange={setFrequency}
            />
          )}
          <Choice
            label="有效时间"
            value={days}
            options={{ 1: '1 天', 3: '3 天', 7: '7 天' }}
            onChange={setDays}
          />
        </div>
        {!position && frequency === 'bar' && (priceRule || channelRule) && (
          <p>价格穿越按 5F 去重。</p>
        )}
        {!position && frequency === 'daily' && <p>夜盘计入下一交易日。</p>}
        {rule && (
          <p className="leading-5 text-slate-500">
            保存后重置提醒次数，有效期从保存时重新计算。
            {!rule.enabled && '此监控将保持暂停。'}
          </p>
        )}
        {save.error && (
          <p role="alert" className="text-red-600">
            {save.error.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" color="gray" variant="soft" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" color="teal" loading={save.isPending}>
            {rule ? '保存并重置' : '开始监控'}
          </Button>
        </div>
      </fieldset>
    </form>
  )
}
