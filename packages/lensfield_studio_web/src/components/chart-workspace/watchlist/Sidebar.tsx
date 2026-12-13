import { StarFilledIcon, StarIcon, TargetIcon } from '@radix-ui/react-icons'
import { interactive } from '../controls'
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
  const tabClass = `${interactive} flex w-full flex-col items-center gap-1.5 rounded-md py-2.5 text-[11px]! leading-4! font-medium! text-slate-500 hover:bg-slate-100 aria-expanded:bg-teal-50 aria-expanded:text-teal-800`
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
        className="z-10 flex w-11 shrink-0 flex-col gap-1 border-l border-slate-200 bg-slate-50/70 px-1 py-1.5"
      >
        <button
          type="button"
          onClick={() => {
            setScannerOpen(false)
            onToggle()
          }}
          aria-expanded={open}
          aria-label="自选合约"
          className={tabClass}
        >
          {open ? <StarFilledIcon width={17} height={17} /> : <StarIcon width={17} height={17} />}
          自选
        </button>
        <button
          type="button"
          onClick={toggleScanner}
          aria-expanded={scannerOpen}
          aria-label="机会扫描"
          className={tabClass}
        >
          <TargetIcon width={17} height={17} />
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
