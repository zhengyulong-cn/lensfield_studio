import { intervals } from './config'

type Props = {
  symbol: string
  name: string
  period: number
  onPeriodChange: (period: number) => void
  onToggleWatchlist: () => void
}

export default function Toolbar({
  period,
  onPeriodChange,
}: Props) {
  const controlClass =
    'rounded p-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 cursor-pointer'

  return (
    <div className="flex min-h-8 shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-200 bg-[#f8f9fb] p-1 whitespace-nowrap">
      <div className="flex shrink-0 items-center gap-1" role="group" aria-label="图表周期">
        {intervals.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={period === item.value}
            onClick={() => onPeriodChange(item.value)}
            className={`${controlClass} ${period === item.value ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-200'}`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}
