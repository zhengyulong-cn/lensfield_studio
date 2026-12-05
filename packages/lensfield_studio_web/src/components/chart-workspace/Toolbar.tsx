import { intervals } from './config'

type Props = {
  period: number
  onPeriodChange: (period: number) => void
  onSearch: () => void
  onScan: () => void
}

export default function Toolbar({ period, onPeriodChange, onSearch, onScan }: Props) {
  const controlClass =
    'rounded p-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 cursor-pointer'

  return (
    <div className="flex min-h-8 shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-200 bg-[#f8f9fb] p-1 whitespace-nowrap">
      <button
        type="button"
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
      </button>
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
      <button
        type="button"
        onClick={onScan}
        className="ml-auto shrink-0 rounded px-3 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
      >
        技术信号扫描
      </button>
    </div>
  )
}
