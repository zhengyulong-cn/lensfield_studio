import { ChevronDownIcon } from '@radix-ui/react-icons'
import { interactive, toolbarButton } from '../controls'
import { Popover } from '@radix-ui/themes'
import type { ChartLayout } from './layout'

const choices: { value: ChartLayout; label: string }[] = [
  { value: 'single', label: '单图' },
  { value: '1x2', label: '1×2 左右' },
  { value: '2x1', label: '2×1 上下' },
  { value: '2x2', label: '2×2' },
]

function LayoutIcon({ layout }: { layout: ChartLayout }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-[14px] w-4 shrink-0 gap-[2px] rounded-[2px] border border-current p-[2px] ${layout === '1x2' || layout === '2x2' ? 'grid-cols-2' : 'grid-cols-1'}`}
    >
      {Array.from({ length: layout === 'single' ? 1 : layout === '2x2' ? 4 : 2 }, (_, i) => (
        <span key={i} className="rounded-[0.5px] bg-current opacity-75" />
      ))}
    </span>
  )
}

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
        <button type="button" className={`${toolbarButton} max-sm:px-1.5`}>
          <LayoutIcon layout={value} />
          <span>
            布局
            <span className="max-sm:sr-only">
              {' '}
              · {choices.find((item) => item.value === value)?.label}
            </span>
          </span>
          <ChevronDownIcon className="text-slate-500 max-sm:hidden" />
        </button>
      </Popover.Trigger>
      <Popover.Content size="1" align="start" sideOffset={6} aria-label="选择图表布局">
        <div className="grid grid-cols-2 gap-1" role="group" aria-label="图表布局">
          {choices.map((item) => (
            <Popover.Close key={item.value}>
              <button
                type="button"
                aria-pressed={value === item.value}
                onClick={() => onChange(item.value)}
                className={`${interactive} flex min-w-28 items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-[13px]! ${value === item.value ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-600/30 ring-inset' : 'text-slate-700 hover:bg-slate-100'}`}
              >
                <LayoutIcon layout={item.value} />
                {item.label}
              </button>
            </Popover.Close>
          ))}
        </div>
      </Popover.Content>
    </Popover.Root>
  )
}
