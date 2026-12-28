import { useState, type FormEvent } from 'react'
import { Button, Popover, Select, TextField, Tooltip } from '@radix-ui/themes'
import { Cross2Icon, TrashIcon } from '@radix-ui/react-icons'
import { useDrawings, visibleDrawings } from './context'
import { resolveStyle } from './styles'
import type { DrawingStyle } from './strategies/types'

const colors = [
  '#2563eb',
  '#00aaff',
  '#0d9488',
  '#16a34a',
  '#eab308',
  '#f97316',
  '#dc2626',
  '#f43f5e',
  '#a855f7',
  '#475569',
  '#000000',
  '#ffffff',
]

function ColorPicker({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [hex, setHex] = useState(value)
  const [error, setError] = useState(false)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = hex.trim()
    if (!/^#[0-9a-f]{6}$/i.test(value)) {
      setError(true)
      return
    }
    onChange(value.toLowerCase())
    setOpen(false)
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setHex(value)
          setError(false)
        }
        setOpen(next)
      }}
    >
      <Tooltip content={label} side="top">
        <Popover.Trigger>
          <button
            type="button"
            aria-label={label}
            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600"
          >
            <span
              className="size-4 rounded-sm border border-slate-300"
              style={{ backgroundColor: value }}
            />
            <span>{label}</span>
          </button>
        </Popover.Trigger>
      </Tooltip>
      <Popover.Content size="2" side="top" align="center" className="w-48!">
        <div className="mb-2 grid grid-cols-6 gap-1">
          {colors.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={label + ' ' + color}
              aria-pressed={value.toLowerCase() === color}
              onClick={() => {
                onChange(color)
                setOpen(false)
              }}
              className="size-6 cursor-pointer rounded border border-slate-300 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600 aria-pressed:ring-2 aria-pressed:ring-teal-700 aria-pressed:ring-offset-1"
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
        <form onSubmit={submit} className="flex gap-1">
          <TextField.Root
            aria-label={label + '十六进制值'}
            size="1"
            color="teal"
            value={hex}
            onChange={(event) => {
              setHex(event.target.value)
              setError(false)
            }}
            maxLength={7}
            className="min-w-0 flex-1"
          />
          <Button type="submit" size="1" color="teal">
            应用
          </Button>
        </form>
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-600">
            请输入 #RRGGBB 格式
          </p>
        )}
      </Popover.Content>
    </Popover.Root>
  )
}

export default function DrawingStyleToolbar({
  symbol,
  period,
  active,
}: {
  symbol: string
  period: number
  active: boolean
}) {
  const state = useDrawings()
  const drawing =
    active && !state.tool
      ? visibleDrawings(state.drawings, symbol, period).find((item) => item.id === state.selected)
      : undefined
  if (!drawing) return null
  const style = resolveStyle(drawing)
  const isText = drawing.tool === 'text'
  const isPosition = drawing.tool === 'long_position' || drawing.tool === 'short_position'
  const hasFill =
    isPosition ||
    drawing.tool === 'rectangle' ||
    drawing.tool === 'measure' ||
    drawing.tool === 'arrow_up' ||
    drawing.tool === 'arrow_down'
  function change(part: Partial<DrawingStyle>) {
    if (!drawing) return
    state.update(drawing.id, { style: { ...drawing.style, ...part } })
  }
  return (
    <div
      role="toolbar"
      aria-label="绘图样式"
      className="absolute bottom-8 left-1/2 z-20 flex max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-lg shadow-slate-900/10"
    >
      <ColorPicker
        label={isText ? '文字颜色' : '边框色'}
        value={style.borderColor}
        onChange={(borderColor) => change({ borderColor })}
      />
      {isText && (
        <>
          <TextField.Root
            aria-label="文本内容"
            placeholder="输入文本"
            size="1"
            color="teal"
            value={drawing.text ?? ''}
            maxLength={200}
            onChange={(event) => state.update(drawing.id, { text: event.target.value })}
            className="w-40!"
          />
          <Select.Root
            size="1"
            value={String(drawing.fontSize ?? 14)}
            onValueChange={(value) => state.update(drawing.id, { fontSize: Number(value) })}
          >
            <Select.Trigger aria-label="字体大小" className="cursor-pointer!" />
            <Select.Content color="teal" position="popper" side="top">
              {[10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48].map((size) => (
                <Select.Item key={size} value={String(size)}>
                  {size} px
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        </>
      )}
      {hasFill && (
        <ColorPicker
          label={isPosition ? '盈利区填充' : '填充色'}
          value={style.fillColor}
          onChange={(fillColor) => change({ fillColor })}
        />
      )}
      {isPosition && (
        <ColorPicker
          label="亏损区填充"
          value={style.secondaryFillColor}
          onChange={(secondaryFillColor) => change({ secondaryFillColor })}
        />
      )}
      {!isText && (
        <Select.Root
          size="1"
          value={String(style.borderWidth)}
          onValueChange={(value) => change({ borderWidth: Number(value) })}
        >
          <Select.Trigger aria-label="边框粗细" className="cursor-pointer!" />
          <Select.Content color="teal" position="popper" side="top">
            {[1, 2, 3, 4, 5, 6].map((width) => (
              <Select.Item key={width} value={String(width)}>
                {width} px
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
      )}
      <Tooltip content="删除绘图" side="top">
        <button
          type="button"
          aria-label="删除当前绘图"
          onClick={() => state.remove(drawing.id)}
          className="grid size-8 cursor-pointer place-items-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-600"
        >
          <TrashIcon />
        </button>
      </Tooltip>
      <Tooltip content="取消选中" side="top">
        <button
          type="button"
          aria-label="取消选中绘图"
          onClick={() => state.setSelected(null)}
          className="grid size-8 cursor-pointer place-items-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <Cross2Icon />
        </button>
      </Tooltip>
    </div>
  )
}
