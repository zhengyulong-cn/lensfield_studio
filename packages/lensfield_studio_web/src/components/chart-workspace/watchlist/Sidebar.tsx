import { BellIcon, StarFilledIcon, StarIcon, TargetIcon, ReaderIcon } from '@radix-ui/react-icons'
import { interactive } from '../controls'
import WatchlistPanel from './WatchlistPanel'
import WatchlistSignals from './WatchlistSignals'
import type { WatchlistPanelProps } from './WatchlistPanel'
import { useState, type ReactNode } from 'react'
import OpportunityPanel from '../scanner/OpportunityPanel'
import type { OpportunityFeed } from '../types'

export type { Contract } from '../types'

type Props = Omit<WatchlistPanelProps, 'onClose'> & {
  renderReview?: (close: () => void) => ReactNode
  renderPositions?: (close: () => void) => ReactNode
  opportunityFeed: OpportunityFeed
}

export default function Sidebar({
  renderReview,
  renderPositions,
  opportunityFeed,
  ...watchlistProps
}: Props) {
  const tabClass = `${interactive} flex w-full flex-col items-center gap-1.5 rounded-md py-2.5 text-[11px]! leading-4! font-medium! text-slate-500 hover:bg-slate-100 aria-expanded:bg-teal-50 aria-expanded:text-teal-800`
  const [panel, setPanel] = useState<'watchlist' | 'scanner' | 'review' | 'positions' | null>(
    'watchlist',
  )
  const open = panel === 'watchlist'
  const scannerOpen = panel === 'scanner'
  const close = () => setPanel(null)
  const [scannerMounted, setScannerMounted] = useState(false)
  function toggleScanner() {
    setScannerMounted(true)
    setPanel(scannerOpen ? null : 'scanner')
  }
  return (
    <>
      {open && (
        <aside
          aria-label="合约列表"
          className="absolute inset-y-0 right-11 z-10 grid min-h-0 w-[min(18rem,calc(100%-2.75rem))] grid-rows-[minmax(0,2fr)_minmax(0,1fr)] border-l border-slate-200 bg-white shadow-lg shadow-slate-900/5 md:static md:w-72 md:shrink-0 md:shadow-none"
        >
          <WatchlistPanel {...watchlistProps} onClose={close} />
          <section
            aria-label="所选合约信号"
            className="min-h-0 overflow-y-auto overscroll-contain border-t border-slate-200 [scrollbar-width:thin]"
          >
            {watchlistProps.symbol ? (
              <WatchlistSignals
                key={watchlistProps.symbol}
                symbol={watchlistProps.symbol}
                feed={opportunityFeed}
              />
            ) : (
              <p className="grid h-full place-items-center text-xs text-slate-500">
                选择合约查看信号
              </p>
            )}
          </section>
        </aside>
      )}
      {panel === 'review' && renderReview?.(close)}
      {panel === 'positions' && renderPositions?.(close)}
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
            onClose={close}
          />
        </div>
      )}
      <aside
        aria-label="侧边工具栏"
        className="z-10 flex w-11 shrink-0 flex-col gap-1 border-l border-slate-200 bg-slate-50/70 px-1 py-1.5"
      >
        <button
          type="button"
          onClick={() => setPanel(open ? null : 'watchlist')}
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
        {renderReview && (
          <button
            type="button"
            onClick={() => setPanel(panel === 'review' ? null : 'review')}
            aria-expanded={panel === 'review'}
            aria-label="记录复盘"
            className={tabClass}
          >
            <ReaderIcon width={17} height={17} />
            <span>
              记录
              <br />
              复盘
            </span>
          </button>
        )}
        {renderPositions && (
          <button
            type="button"
            aria-expanded={panel === 'positions'}
            aria-label="持仓监控"
            className={tabClass}
            onClick={() => setPanel(panel === 'positions' ? null : 'positions')}
          >
            <BellIcon width={17} height={17} />
            <span>
              持仓
              <br />
              监控
            </span>
          </button>
        )}
      </aside>
    </>
  )
}
