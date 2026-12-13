import { Checkbox, Popover } from '@radix-ui/themes'
import {
  BarChartIcon,
  ChevronDownIcon,
  CounterClockwiseClockIcon,
  Crosshair2Icon,
  MagnifyingGlassIcon,
} from '@radix-ui/react-icons'
import { interactive, toolButton } from './controls'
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
  return (
    <div className="flex shrink-0 items-center gap-1 overflow-x-auto max-[900px]:flex-wrap border-b border-slate-200 bg-white px-2 py-1.5 whitespace-nowrap [scrollbar-width:thin]">
      <button
        type="button"
        onClick={onSearch}
        aria-haspopup="dialog"
        className={`${toolButton} border border-slate-200 bg-slate-50`}
      >
        <MagnifyingGlassIcon width={16} height={16} />
        <span className="max-[450px]:sr-only">搜索合约</span>
      </button>
      <span className="mx-1.5 h-5 w-px shrink-0 bg-slate-200" />
      <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="图表周期">
        {intervals.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={period === item.value}
            onClick={() => onPeriodChange(item.value)}
            className={`${interactive} h-8 rounded-md px-1.5 text-xs! sm:px-2.5 sm:text-[13px]! font-medium! tabular-nums ${period === item.value ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <span className="mx-1.5 h-5 w-px shrink-0 bg-slate-200 max-[900px]:h-0 max-[900px]:basis-full max-[900px]:mx-0" />
      <Popover.Root>
        <Popover.Trigger>
          <button type="button" className={`${toolButton} max-sm:px-1.5`}>
            <BarChartIcon />
            指标
            {enabledIndicators.length > 0 && (
              <span className="rounded bg-teal-50 px-1.5 text-[11px] leading-5 font-semibold text-teal-800 tabular-nums">
                {enabledIndicators.length}
              </span>
            )}
            <ChevronDownIcon className="text-slate-500 max-sm:hidden" />
          </button>
        </Popover.Trigger>
        <Popover.Content size="1" width="264px" align="start" sideOffset={6} aria-label="图表指标">
          <h3 className="px-2 py-1.5 text-xs font-semibold text-slate-500">图表指标</h3>
          {indicators.map((indicator) => (
            <label
              key={indicator.id}
              className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-slate-50"
            >
              <Checkbox
                color="teal"
                checked={enabledIndicators.includes(indicator.id)}
                onCheckedChange={(checked) => onIndicatorChange(indicator.id, checked === true)}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-900">{indicator.label}</span>
                <span className="block text-xs text-slate-500">{indicator.description}</span>
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                {indicator.placement === 'pane' ? '副图' : '主图'}
              </span>
            </label>
          ))}
        </Popover.Content>
      </Popover.Root>
      <LayoutPicker value={layout} onChange={onLayoutChange} />
      <button
        type="button"
        onClick={onReplay}
        disabled={layout !== 'single'}
        title={layout !== 'single' ? '回放暂不支持多图布局' : undefined}
        aria-pressed={replayMode !== 'off'}
        className={`${toolButton} max-sm:px-1.5 aria-pressed:bg-teal-50 aria-pressed:text-teal-800`}
      >
        <CounterClockwiseClockIcon />
        回放
      </button>
      <button
        type="button"
        onClick={onScan}
        aria-haspopup="dialog"
        className={`${interactive} ml-auto inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-teal-50 px-1.5 text-[13px]! sm:px-3 font-medium! text-teal-800 hover:bg-teal-100`}
      >
        <Crosshair2Icon width={16} height={16} />
        <span>
          <span className="max-sm:sr-only">技术信号</span>扫描
        </span>
      </button>
    </div>
  )
}
