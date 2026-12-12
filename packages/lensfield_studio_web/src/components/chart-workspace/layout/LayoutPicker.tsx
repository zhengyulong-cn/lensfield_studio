import { Button, Popover } from '@radix-ui/themes'
import type { ChartLayout } from './layout'

const choices: { value: ChartLayout; label: string; columns: number; rows: number }[] = [
  { value: 'single', label: '单图', columns: 1, rows: 1 },
  { value: '1x2', label: '1×2 左右', columns: 2, rows: 1 },
  { value: '2x1', label: '2×1 上下', columns: 1, rows: 2 },
  { value: '2x2', label: '2×2', columns: 2, rows: 2 },
]

export default function LayoutPicker({
  value,
  onChange,
}: {
  value: ChartLayout
  onChange: (value: ChartLayout) => void
}) {
  return (
    <Popover.Root>
      <Popover.Trigger>
        <Button type="button" size="1" variant="soft" color="gray">
          布局 · {choices.find((item) => item.value === value)?.label}
        </Button>
      </Popover.Trigger>
      <Popover.Content size="2" aria-label="选择图表布局">
        <div className="grid grid-cols-2 gap-1" role="group" aria-label="图表布局">
          {choices.map((item) => (
            <Popover.Close key={item.value}>
              <button
                type="button"
                aria-pressed={value === item.value}
                onClick={() => onChange(item.value)}
                className={`flex min-w-24 items-center gap-2 rounded-md px-2 py-2 text-left text-xs focus-visible:outline-2 focus-visible:outline-indigo-600 ${value === item.value ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-100'}`}
              >
                <span
                  aria-hidden="true"
                  className="grid h-5 w-6 shrink-0 gap-0.5 rounded-[3px] border border-current p-0.5"
                  style={{
                    gridTemplateColumns: `repeat(${item.columns}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${item.rows}, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: item.rows * item.columns }, (_, index) => (
                    <span key={index} className="rounded-[1px] bg-current opacity-60" />
                  ))}
                </span>
                {item.label}
              </button>
            </Popover.Close>
          ))}
        </div>
      </Popover.Content>
    </Popover.Root>
  )
}
