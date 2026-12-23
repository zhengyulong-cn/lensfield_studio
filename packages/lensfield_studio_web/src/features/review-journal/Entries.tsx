import { useState } from 'react'
import { Dialog, IconButton, TextArea, Tooltip } from '@radix-ui/themes'
import {
  Cross2Icon,
  ExternalLinkIcon,
  ImageIcon,
  LinkBreak2Icon,
  TrashIcon,
} from '@radix-ui/react-icons'
import {
  clipboardImages,
  imageUrl,
  validateImages,
  type ImageItem,
  type UploadedFile,
} from '../../apis/uploads'
import FileUpload from '../../components/FileUpload'
import { displayNumber, displayTime } from '../trade-records/model'
import TradeTags from '../trade-records/TradeTags'
import { press } from '../trade-records/FormDialog'
import type { LinkedTrade, Observation } from './model'

function Gallery({ images }: { images: UploadedFile[] }) {
  if (!images.length)
    return (
      <div className="flex min-h-28 items-center justify-center gap-2 rounded-md bg-slate-50 text-xs text-slate-400">
        <ImageIcon />
        暂无截图
      </div>
    )
  return (
    <div className="grid min-w-0 content-start gap-2">
      {images.map((file, i) => (
        <Dialog.Root key={file.id}>
          <Dialog.Trigger>
            <button
              type="button"
              aria-label={`放大截图 ${i + 1}`}
              className="cursor-zoom-in overflow-hidden rounded-md border border-slate-200 bg-slate-50 hover:border-teal-500 focus-visible:outline-teal-600"
            >
              <img
                className="max-h-80 w-full object-contain"
                src={imageUrl(file)}
                alt={file.name}
                loading="lazy"
              />
            </button>
          </Dialog.Trigger>
          <Dialog.Content
            maxWidth="94vw"
            className="max-h-[94dvh]! p-3!"
            aria-describedby={undefined}
          >
            <div className="mb-2 flex items-center gap-3 px-1">
              <Dialog.Title size="2" mb="0" className="mr-auto truncate">
                {file.name}
              </Dialog.Title>
              <a
                className="flex shrink-0 items-center gap-1 text-xs text-teal-700"
                href={imageUrl(file)}
                target="_blank"
                rel="noreferrer"
              >
                查看原图
                <ExternalLinkIcon />
              </a>
              <Dialog.Close>
                <IconButton variant="ghost" color="gray" aria-label="关闭截图" className={press}>
                  <Cross2Icon />
                </IconButton>
              </Dialog.Close>
            </div>
            <img
              src={imageUrl(file)}
              alt={file.name}
              className="mx-auto max-h-[80dvh] object-contain"
            />
          </Dialog.Content>
        </Dialog.Root>
      ))}
    </div>
  )
}

const entry =
  'grid min-w-0 grid-cols-1 items-start gap-4 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]'
const prose = 'whitespace-pre-wrap wrap-anywhere text-sm leading-6 text-slate-700'

export function TradeEntry({ trade, unlink }: { trade: LinkedTrade; unlink?: () => void }) {
  const long = trade.direction === 'long'
  const profit = trade.profit ?? 0
  return (
    <article className={entry}>
      <Gallery images={trade.screenshots} />
      <div className="min-w-0 space-y-3 text-xs text-slate-600 tabular-nums">
        <header className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-mono text-base font-semibold wrap-anywhere text-slate-950">
              {trade.contract}
            </h3>
            <span
              className={`rounded px-1.5 py-0.5 font-medium ${long ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}
            >
              {long ? '多' : '空'} {trade.lots} 手
            </span>
            {unlink && (
              <Tooltip content="解除关联">
                <IconButton
                  size="1"
                  color="gray"
                  variant="ghost"
                  className={`${press} ml-auto!`}
                  aria-label={`解除关联 #${trade.id}`}
                  onClick={unlink}
                >
                  <LinkBreak2Icon />
                </IconButton>
              </Tooltip>
            )}
          </div>
          <p className="wrap-anywhere text-slate-500">
            {trade.account_name} · {trade.account} · #{trade.id}
          </p>
        </header>
        <div className="space-y-1 border-y border-slate-100 py-2 leading-5">
          <div className="flex flex-wrap gap-x-2">
            <span>开仓</span>
            <time>{displayTime(trade.open_time)}</time>
            <strong className="ml-auto">{displayNumber(trade.open_price)}</strong>
          </div>
          <div className="flex flex-wrap gap-x-2">
            <span>平仓</span>
            {trade.close_time ? (
              <>
                <time>{displayTime(trade.close_time)}</time>
                <strong className="ml-auto">{displayNumber(trade.close_price)}</strong>
              </>
            ) : (
              '未平仓'
            )}
          </div>
          <div className="flex flex-wrap justify-between gap-x-2">
            <span>手续费 {displayNumber(trade.fee)}</span>
            <span>
              操作盈亏{' '}
              <strong className={profit > 0 ? 'text-red-600' : profit < 0 ? 'text-green-700' : ''}>
                {profit > 0 ? '+' : ''}
                {displayNumber(trade.profit)}
              </strong>
            </span>
          </div>
        </div>
        {trade.tags.length > 0 && <TradeTags tags={trade.tags} />}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1.5 leading-5 [&_dt]:text-slate-500 [&_dd]:whitespace-pre-wrap [&_dd]:wrap-anywhere [&_dd]:text-slate-800">
          <dt>开仓缘由</dt>
          <dd>{trade.open_reason || '—'}</dd>
          <dt>平仓缘由</dt>
          <dd>{trade.close_reason || '—'}</dd>
          <dt>操作反思</dt>
          <dd>{trade.reflection || '—'}</dd>
        </dl>
      </div>
    </article>
  )
}

type EditorProps = {
  item: Observation
  label: string
  onChange: (next: Observation) => void
  onRemove: () => void
  disabled: boolean
}

function ImageEditor({ item, label, onChange, onRemove, disabled }: EditorProps) {
  const [error, setError] = useState('')
  function update(images: ImageItem[]) {
    const message = validateImages(images)
    setError(message)
    if (!message) onChange({ ...item, images })
  }
  return (
    <div
      className={entry}
      onPaste={(event) => {
        const files = clipboardImages(event.clipboardData.items)
        if (!files.length || disabled) return
        event.preventDefault()
        update([...item.images, ...files])
      }}
    >
      <div className="min-w-0">
        <FileUpload value={item.images} onChange={update} disabled={disabled} />
        {error && (
          <p role="alert" className="mt-2 text-xs text-red-700">
            {error}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-500">
          {label}
          <Tooltip content="移除条目">
            <IconButton
              aria-label={`移除${label}`}
              size="1"
              variant="ghost"
              color="red"
              className={press}
              disabled={disabled}
              onClick={onRemove}
            >
              <TrashIcon />
            </IconButton>
          </Tooltip>
        </div>
        <TextArea
          color="teal"
          aria-label={label + '说明'}
          placeholder="写下当时的判断和后续走势…"
          resize="vertical"
          rows={4}
          maxLength={10000}
          value={item.description}
          disabled={disabled}
          onChange={(event) => onChange({ ...item, description: event.target.value })}
        />
      </div>
    </div>
  )
}

export const grid = 'grid grid-cols-1 gap-4 min-[1152px]:grid-cols-2'

export function Observations({
  items,
  title,
  update,
  disabled,
}: {
  items: Observation[]
  title: string
  update?: (items: Observation[]) => void
  disabled: boolean
}) {
  return (
    <div className={grid}>
      {items.map((item, index) =>
        update ? (
          <ImageEditor
            key={index}
            item={item}
            label={`${title} ${index + 1}`}
            disabled={disabled}
            onChange={(next) => update(items.map((row, i) => (i === index ? next : row)))}
            onRemove={() => update(items.filter((_, i) => i !== index))}
          />
        ) : (
          <figure key={index} className={entry}>
            <Gallery images={item.images as UploadedFile[]} />
            <figcaption className={prose}>{item.description || '—'}</figcaption>
          </figure>
        ),
      )}
    </div>
  )
}
