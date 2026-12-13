import { Button, Checkbox, Spinner, Switch, Tooltip } from '@radix-ui/themes'
import { contractKey } from '../../components/chart-workspace/watchlists'
import type { ManagedContract } from './contracts'

const formatTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'short',
  timeStyle: 'short',
})
const formatCount = new Intl.NumberFormat('zh-CN')
const displayNumber = (value: string | number | null) =>
  value == null ? '—' : String(Number(value))

function BarTime({ value }: { value: string | null }) {
  if (!value) return <span className="text-slate-400">—</span>
  const [date, time] = formatTime.format(new Date(value)).split(' ')
  return (
    <time dateTime={value}>
      {date} <span className="ml-1 text-slate-500">{time}</span>
    </time>
  )
}

type Props = {
  rows: ManagedContract[]
  selected: Set<string>
  selectAll: boolean | 'indeterminate'
  total: number
  onSelect: (keys: string[] | null, checked: boolean) => void
  busy: boolean
  updating: string | null
  saving: Record<string, boolean>
  onRealtime: (key: string, enabled: boolean) => void
  onUpdate: (key: string) => void
  onDelete: (key: string) => void
}

export default function ContractTable({
  rows,
  selected,
  selectAll,
  total,
  onSelect,
  busy,
  updating,
  saving,
  onRealtime,
  onUpdate,
  onDelete,
}: Props) {
  const blockUpdates = busy || Object.keys(saving).length > 0
  return (
    <table className="w-full min-w-[1110px] border-separate border-spacing-0 text-left text-[13px] whitespace-nowrap tabular-nums">
      <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600 [&_th]:h-10 [&_th]:border-y [&_th]:border-slate-200 [&_th]:px-3 [&_th]:font-medium">
        <tr>
          <th scope="col" className="w-11 text-center">
            <Tooltip content={`跨页选择全部 ${total} 个匹配合约`}>
              <span className="inline-flex align-middle">
                <Checkbox
                  color="teal"
                  aria-label="选择全部匹配合约"
                  checked={selectAll}
                  disabled={busy || !total}
                  onCheckedChange={(checked) => onSelect(null, checked === true)}
                />
              </span>
            </Tooltip>
          </th>
          <th scope="col">交易所</th>
          <th scope="col">合约名称</th>
          <th scope="col" className="sticky left-0 bg-slate-50">
            合约代码
          </th>
          <th scope="col" className="text-right">
            最小变动单位
          </th>
          <th scope="col" className="text-right">
            一手最小波动
          </th>
          <th scope="col" className="text-right">
            K 线数量
          </th>
          <th scope="col" className="pl-6!">
            最早 K 线
          </th>
          <th scope="col">最新 K 线</th>
          <th scope="col" className="text-center">
            实时采集
          </th>
          <th scope="col" className="right-0 w-30 border-l bg-slate-50 text-center sm:sticky">
            操作
          </th>
        </tr>
      </thead>
      <tbody className="text-slate-600 [&_td]:h-11 [&_td]:border-b [&_td]:border-slate-100 [&_td]:px-3">
        {rows.map((item) => {
          const key = contractKey(item)
          const checked = selected.has(key)
          const disabledReason = !item.count
            ? '请先更新 K 线数据'
            : !item.hasInstrument
              ? '请先同步合约列表'
              : undefined
          const isSaving = key in saving
          return (
            <tr
              key={key}
              data-selected={checked}
              className="bg-white hover:bg-slate-50 data-[selected=true]:bg-teal-50 data-[selected=true]:hover:bg-teal-100"
            >
              <td className="text-center">
                <Checkbox
                  color="teal"
                  aria-label={`选择 ${item.exchange}.${item.contract}`}
                  checked={checked}
                  disabled={busy}
                  onCheckedChange={(value) => onSelect([key], value === true)}
                />
              </td>
              <td>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium tracking-wide">
                  {item.exchange}
                </span>
              </td>
              <td className="font-medium text-slate-900">{item.name || '—'}</td>
              <td className="sticky left-0 z-1 bg-inherit font-mono text-slate-700">
                {item.contract}
              </td>
              <td className="text-right">{displayNumber(item.priceTick)}</td>
              <td className="text-right">{displayNumber(item.tickValue)}</td>
              <td
                className={
                  item.count ? 'text-right font-medium text-slate-900' : 'text-right text-slate-400'
                }
              >
                {formatCount.format(item.count)}
              </td>
              <td className="pl-6!">
                <BarTime value={item.first} />
              </td>
              <td>
                <BarTime value={item.last} />
              </td>
              <td className="text-center" title={disabledReason}>
                <Switch
                  color="teal"
                  size="1"
                  aria-label={`${item.exchange} ${item.contract} 实时采集`}
                  checked={saving[key] ?? item.realtimeEnabled}
                  disabled={busy || !!disabledReason || isSaving}
                  onCheckedChange={(value) => onRealtime(key, value)}
                />
              </td>
              <td className="right-0 z-1 border-l bg-inherit sm:sticky">
                <div className="flex items-center justify-center gap-3">
                  <Button
                    type="button"
                    size="1"
                    color="teal"
                    variant="ghost"
                    disabled={blockUpdates}
                    className="enabled:cursor-pointer! motion-safe:enabled:active:scale-[0.97]"
                    onClick={() => onUpdate(key)}
                  >
                    {updating === key ? <Spinner size="1" /> : '更新'}
                  </Button>
                  <span aria-hidden="true" className="h-3 w-px bg-slate-200" />
                  <Button
                    type="button"
                    size="1"
                    color="red"
                    variant="ghost"
                    disabled={blockUpdates || !item.count}
                    className="enabled:cursor-pointer! motion-safe:enabled:active:scale-[0.97]"
                    onClick={() => onDelete(key)}
                  >
                    删除
                  </Button>
                </div>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
