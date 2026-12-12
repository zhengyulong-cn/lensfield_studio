import { Button, Checkbox, Popover } from '@radix-ui/themes'
import { indicators } from './chart/indicators'
import { intervals } from './config'
import LayoutPicker from './layout/LayoutPicker'
import type { ChartLayout } from './layout/layout'

type Props = {
  period: number
  onPeriodChange: (period: number) => void
  onSearch: () => void
  onScan: () => void
  replayMode: 'off' | 'selecting' | 'active'
  onReplay: () => void
  enabledIndicators: string[]
  onIndicatorChange: (id: string, enabled: boolean) => void
  layout: ChartLayout
  onLayoutChange: (layout: ChartLayout) => void
}

export default function Toolbar({
  period,
  onPeriodChange,
  onSearch,
  onScan,
  replayMode,
  onReplay,
  enabledIndicators,
  onIndicatorChange,
  layout,
  onLayoutChange,
}: Props) {
  const controlClass =
    'rounded p-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 cursor-pointer'

  return (
    <div className="flex min-h-8 shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-200 bg-[#f8f9fb] p-1 whitespace-nowrap">
      <div
        onClick={onSearch}
        className="mr-1 flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          className="h-4 w-4"
        >
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4 4" />
        </svg>
        搜索合约
      </div>
      <div className="flex shrink-0 items-center gap-1" role="group" aria-label="图表周期">
        {intervals.map((item) => (
          <button
            key={item.value}
            aria-pressed={period === item.value}
            onClick={() => onPeriodChange(item.value)}
            className={`${controlClass} ${period === item.value ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-200'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <Popover.Root>
        <Popover.Trigger>
          <Button type="button" variant="soft" color="gray" size="1">
            指标{enabledIndicators.length ? ` (${enabledIndicators.length})` : ''}
          </Button>
        </Popover.Trigger>
        <Popover.Content size="2" width="240px" aria-label="图表指标">
          <p className="mb-3 text-sm font-semibold text-slate-900">图表指标</p>
          <div className="flex flex-col gap-2">
            {indicators.map((indicator) => (
              <label
                key={indicator.id}
                className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-sm text-slate-800 hover:bg-slate-50"
              >
                <Checkbox
                  checked={enabledIndicators.includes(indicator.id)}
                  onCheckedChange={(checked) => onIndicatorChange(indicator.id, checked === true)}
                />
                <span>
                  <span className="block font-medium">{indicator.label}</span>
                  <span className="block text-xs text-slate-500">{indicator.description}</span>
                </span>
              </label>
            ))}
          </div>
        </Popover.Content>
      </Popover.Root>
      <LayoutPicker value={layout} onChange={onLayoutChange} />
      <Button
        type="button"
        variant={replayMode === 'off' ? 'soft' : 'solid'}
        color="indigo"
        size="1"
        onClick={onReplay}
        disabled={layout !== 'single'}
        title={layout !== 'single' ? '回放暂不支持多图布局' : undefined}
        aria-pressed={replayMode !== 'off'}
      >
        回放
      </Button>
      <Button color="orange" onClick={onScan}>
        技术信号扫描
      </Button>
    </div>
  )
}
