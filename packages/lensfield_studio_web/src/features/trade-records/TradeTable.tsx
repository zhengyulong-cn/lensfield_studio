import { useState } from 'react'
import { Checkbox, Dialog, Button, IconButton, Tooltip } from '@radix-ui/themes'
import { Cross2Icon, EyeOpenIcon, ImageIcon, Pencil1Icon, TrashIcon } from '@radix-ui/react-icons'
import { imageUrl } from '../../apis/uploads'
import { displayNumber, displayTime, type Trade } from './model'
import { press } from './FormDialog'
import TradeTags from './TradeTags'

const notes = { open_reason: '开仓缘由', close_reason: '平仓缘由', reflection: '操作反思' } as const
const noteKeys = Object.keys(notes) as (keyof typeof notes)[]

function Direction({ trade }: { trade: Trade }) {
  return trade.direction === 'long' ? (
    <span className="inline-block rounded bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
      做多
    </span>
  ) : (
    <span className="inline-block rounded bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
      做空
    </span>
  )
}

function Profit({ value }: { value: number | null }) {
  const number = value ?? 0
  return (
    <span
      className={
        number > 0
          ? 'font-semibold text-red-600'
          : number < 0
            ? 'font-semibold text-green-700'
            : 'text-slate-600'
      }
    >
      {number > 0 ? '+' : ''}
      {displayNumber(value)}
    </span>
  )
}

function Execution({ time, price }: { time: string | null; price: number | null }) {
  if (!time) return <span className="text-xs text-amber-700">未平仓</span>
  return (
    <div>
      <div className="truncate font-medium text-slate-800" title={displayNumber(price)}>
        {displayNumber(price)}
      </div>
      <time dateTime={time} className="mt-0.5 block text-xs text-slate-500">
        {displayTime(time)}
      </time>
    </div>
  )
}

function Details({
  trade,
  onClose,
  onEdit,
}: {
  trade: Trade
  onClose: () => void
  onEdit: () => void
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Content maxWidth="720px" className="overflow-hidden! p-0!">
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <Dialog.Title size="4" mb="1" className="truncate">
              {trade.contract}
            </Dialog.Title>
            <Dialog.Description size="1" color="gray">
              交易记录 #{trade.id}
            </Dialog.Description>
          </div>
          <div className="flex items-center gap-4">
            <Button color="teal" variant="soft" onClick={onEdit} className={press}>
              <Pencil1Icon />
              编辑
            </Button>
            <Dialog.Close>
              <IconButton variant="ghost" color="gray" aria-label="关闭详情" className={press}>
                <Cross2Icon />
              </IconButton>
            </Dialog.Close>
          </div>
        </header>
        <div className="max-h-[calc(85dvh-88px)] space-y-4 overflow-y-auto px-5 py-4 text-sm text-slate-700 tabular-nums">
          <div className="flex flex-wrap items-center gap-3">
            <Direction trade={trade} /> {trade.lots} 手
            <span className="ml-auto text-slate-500">手续费 {displayNumber(trade.fee)}</span>
            <span>
              操作盈亏 <Profit value={trade.profit} />
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-3">
            <div>
              <div className="mb-1 text-xs text-slate-500">开仓价格 / 时间</div>
              <Execution time={trade.open_time} price={trade.open_price} />
            </div>
            <div>
              <div className="mb-1 text-xs text-slate-500">平仓价格 / 时间</div>
              <Execution time={trade.close_time} price={trade.close_price} />
            </div>
          </div>
          <div>
            <h3 className="mb-1 text-xs text-slate-500">标签</h3>
            <TradeTags tags={trade.tags ?? []} />
          </div>
          {noteKeys.map((key) => (
            <div key={key}>
              <h3 className="mb-1 text-xs text-slate-500">{notes[key]}</h3>
              <p className="whitespace-pre-wrap wrap-anywhere">{trade[key] || '—'}</p>
            </div>
          ))}
          <div>
            <h3 className="mb-2 text-xs text-slate-500">开平仓截图</h3>
            {trade.screenshots.length
              ? trade.screenshots.map((file, i) => (
                  <a
                    key={file.id}
                    href={imageUrl(file)}
                    target="_blank"
                    rel="noreferrer"
                    title="查看原图"
                    className="mb-3 block cursor-zoom-in"
                  >
                    <img
                      className="w-full rounded-md border border-slate-200"
                      loading="lazy"
                      src={imageUrl(file)}
                      alt={`开平仓截图 ${i + 1}`}
                    />
                  </a>
                ))
              : '—'}
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  )
}

type Props = {
  rows: Trade[]
  selected: Set<number>
  busy: boolean
  onSelect: (ids: number[], checked: boolean) => void
  onEdit: (trade: Trade) => void
  onDelete: (trade: Trade) => void
}

export default function TradeTable({ rows, selected, busy, onSelect, onEdit, onDelete }: Props) {
  const [detail, setDetail] = useState<Trade | null>(null)
  const selectedVisible = rows.filter((row) => selected.has(row.id)).length
  return (
    <>
      <table className="w-full min-w-[1350px] table-fixed border-separate border-spacing-0 text-left text-[13px] whitespace-nowrap tabular-nums">
        <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600 [&_th]:h-10 [&_th]:border-b [&_th]:border-slate-200 [&_th]:px-2.5 [&_th]:font-medium">
          <tr>
            <th scope="col" className="w-11 text-center">
              <Checkbox
                color="teal"
                aria-label="选择当前筛选的全部记录"
                disabled={busy || !rows.length}
                checked={
                  selectedVisible === 0
                    ? false
                    : selectedVisible === rows.length
                      ? true
                      : 'indeterminate'
                }
                onCheckedChange={(checked) =>
                  onSelect(
                    rows.map((row) => row.id),
                    checked === true,
                  )
                }
              />
            </th>
            <th scope="col" className="hidden w-16 pl-4! sm:table-cell">
              记录 ID
            </th>
            <th scope="col" className="sticky left-0 w-28 bg-slate-50 sm:w-25">
              合约代码<span className="sm:hidden"> / ID</span>
            </th>
            <th scope="col" className="w-13 text-right">
              手数
            </th>
            <th scope="col" className="w-16 text-center">
              方向
            </th>
            <th scope="col" className="w-39">
              开仓价格 / 时间
            </th>
            <th scope="col" className="w-39">
              平仓价格 / 时间
            </th>
            <th scope="col" className="w-20 text-right">
              手续费
            </th>
            <th scope="col" className="w-24 text-right">
              操作盈亏
            </th>
            <th scope="col" className="w-48">
              标签
            </th>
            {noteKeys.map((key) => (
              <th key={key} scope="col">
                {notes[key]}
              </th>
            ))}
            <th scope="col" className="w-23 text-center">
              开平仓截图
            </th>
            <th scope="col" className="sticky right-0 w-28 border-l bg-slate-50 text-center">
              操作
            </th>
          </tr>
        </thead>
        <tbody className="text-slate-600 [&_td]:h-15 [&_td]:border-b [&_td]:border-slate-100 [&_td]:px-2.5">
          {rows.map((row) => (
            <tr
              key={row.id}
              data-selected={selected.has(row.id)}
              className="bg-white hover:bg-slate-50 data-[selected=true]:bg-teal-50"
            >
              <td className="text-center">
                <Checkbox
                  color="teal"
                  aria-label={`选择交易记录 ${row.id}`}
                  disabled={busy}
                  checked={selected.has(row.id)}
                  onCheckedChange={(checked) => onSelect([row.id], checked === true)}
                />
              </td>
              <td
                className="hidden truncate pl-4! text-xs text-slate-500 sm:table-cell"
                title={String(row.id)}
              >
                {row.id}
              </td>
              <td className="sticky left-0 bg-inherit">
                <button
                  className="block w-full cursor-pointer truncate text-left font-mono! font-semibold! text-slate-900 hover:text-teal-700"
                  title={row.contract}
                  onClick={() => setDetail(row)}
                >
                  {row.contract}
                </button>
                <span className="text-xs text-slate-500 sm:hidden">#{row.id}</span>
              </td>
              <td className="truncate text-right" title={String(row.lots)}>
                {row.lots}
              </td>
              <td className="text-center">
                <Direction trade={row} />
              </td>
              <td>
                <Execution time={row.open_time} price={row.open_price} />
              </td>
              <td>
                <Execution time={row.close_time} price={row.close_price} />
              </td>
              <td className="truncate text-right" title={displayNumber(row.fee)}>
                {displayNumber(row.fee)}
              </td>
              <td className="truncate text-right" title={displayNumber(row.profit)}>
                <Profit value={row.profit} />
              </td>
              <td className="py-2">
                <TradeTags tags={row.tags ?? []} />
              </td>
              {noteKeys.map((key) => (
                <td key={key} className="truncate" title={row[key]}>
                  {row[key] || '—'}
                </td>
              ))}
              <td className="text-center">
                {row.screenshots.length ? (
                  <Button
                    color="teal"
                    variant="soft"
                    size="1"
                    className={press}
                    aria-label={`查看 ${row.screenshots.length} 张截图`}
                    onClick={() => setDetail(row)}
                  >
                    <ImageIcon />
                    {row.screenshots.length}
                  </Button>
                ) : (
                  '—'
                )}
              </td>
              <td className="sticky right-0 border-l bg-inherit">
                <div className="flex items-center justify-center gap-3">
                  <Tooltip content="查看详情">
                    <IconButton
                      aria-label={`查看记录 ${row.id}`}
                      size="1"
                      variant="ghost"
                      color="gray"
                      className={press}
                      onClick={() => setDetail(row)}
                    >
                      <EyeOpenIcon />
                    </IconButton>
                  </Tooltip>
                  <Tooltip content="编辑">
                    <IconButton
                      aria-label={`编辑记录 ${row.id}`}
                      size="1"
                      variant="ghost"
                      color="teal"
                      className={press}
                      disabled={busy}
                      onClick={() => onEdit(row)}
                    >
                      <Pencil1Icon />
                    </IconButton>
                  </Tooltip>
                  <Tooltip content="删除">
                    <IconButton
                      aria-label={`删除记录 ${row.id}`}
                      size="1"
                      variant="ghost"
                      color="red"
                      className={press}
                      disabled={busy}
                      onClick={() => onDelete(row)}
                    >
                      <TrashIcon />
                    </IconButton>
                  </Tooltip>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {detail && (
        <Details
          trade={detail}
          onClose={() => setDetail(null)}
          onEdit={() => {
            setDetail(null)
            onEdit(detail)
          }}
        />
      )}
    </>
  )
}
