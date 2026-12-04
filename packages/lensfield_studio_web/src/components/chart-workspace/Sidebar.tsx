import WatchlistPanel from './WatchlistPanel'
import type { WatchlistPanelProps } from './WatchlistPanel'

export type { Contract } from './WatchlistPanel'

type Props = Omit<WatchlistPanelProps, 'onClose'> & {
  open: boolean
  onToggle: () => void
}

export default function Sidebar({ open, onToggle, ...watchlistProps }: Props) {
  return (
    <>
      {open && <WatchlistPanel {...watchlistProps} onClose={onToggle} />}
      <aside
        aria-label="侧边工具栏"
        className="z-10 w-11 shrink-0 border-l border-slate-200 bg-[#f8f9fb]"
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label="自选合约"
          className={`mt-1 flex w-full flex-col items-center gap-1 border-l-2 py-2 text-[10px] ${open ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-transparent text-slate-500 hover:bg-slate-100'}`}
        >
          <span aria-hidden="true" className="text-lg leading-none">
            ☆
          </span>
          自选
        </button>
      </aside>
    </>
  )
}
