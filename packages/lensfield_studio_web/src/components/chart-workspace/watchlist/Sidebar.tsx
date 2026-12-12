import WatchlistPanel from './WatchlistPanel'
import type { WatchlistPanelProps } from './WatchlistPanel'
import { useState } from 'react'
import OpportunityPanel from '../scanner/OpportunityPanel'
import type { OpportunityFeed } from '../types'

export type { Contract } from '../types'

type Props = Omit<WatchlistPanelProps, 'onClose'> & {
  open: boolean
  onToggle: () => void
  opportunityFeed: OpportunityFeed
}

export default function Sidebar({ open, onToggle, opportunityFeed, ...watchlistProps }: Props) {
  const [scannerOpen, setScannerOpen] = useState(false)
  const [scannerMounted, setScannerMounted] = useState(false)
  function toggleScanner() {
    if (!scannerOpen && open) onToggle()
    setScannerMounted(true)
    setScannerOpen((value) => !value)
  }
  return (
    <>
      {open && <WatchlistPanel {...watchlistProps} onClose={onToggle} />}
      {scannerMounted && (
        <div className={scannerOpen ? 'contents' : 'hidden'}>
          <OpportunityPanel
            lists={watchlistProps.lists}
            activeListId={watchlistProps.activeListId}
            onListSelect={watchlistProps.onListSelect}
            contracts={watchlistProps.contracts}
            symbol={watchlistProps.symbol}
            onSelect={watchlistProps.onSelect}
            feed={opportunityFeed}
            onClose={() => setScannerOpen(false)}
          />
        </div>
      )}
      <aside
        aria-label="侧边工具栏"
        className="z-10 w-11 shrink-0 border-l border-slate-200 bg-[#f8f9fb]"
      >
        <button
          type="button"
          onClick={() => {
            setScannerOpen(false)
            onToggle()
          }}
          aria-expanded={open}
          aria-label="自选合约"
          className={`mt-1 flex w-full flex-col items-center gap-1 border-l-2 py-2 text-[10px] ${open ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-transparent text-slate-500 hover:bg-slate-100'}`}
        >
          <span aria-hidden="true" className="text-lg leading-none">
            ☆
          </span>
          自选
        </button>
        <button
          type="button"
          onClick={toggleScanner}
          aria-expanded={scannerOpen}
          aria-label="机会扫描"
          className={`mt-1 flex w-full flex-col items-center gap-1 border-l-2 py-2 text-[10px] ${scannerOpen ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-transparent text-slate-500 hover:bg-slate-100'}`}
        >
          <span aria-hidden="true" className="text-lg leading-none">
            ⌕
          </span>
          <span>
            机会
            <br />
            扫描
          </span>
        </button>
      </aside>
    </>
  )
}
