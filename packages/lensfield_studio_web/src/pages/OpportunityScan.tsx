import { Spinner } from '@radix-ui/themes'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import OpportunityPanel from '../components/chart-workspace/scanner/OpportunityPanel'
import { opportunityFeed } from '../features/chart-data/opportunityFeed'
import { useContracts, useWatchlists } from '../features/chart-data/workspaceData'

export default function OpportunityScan() {
  const watchlists = useWatchlists()
  const contracts = useContracts()
  const [searchParams] = useSearchParams()
  const [selectedListId, setSelectedListId] = useState<number>()
  const requestedListId = Number(searchParams.get('list'))
  const activeListId = useMemo(() => {
    const requested =
      Number.isInteger(requestedListId) &&
      watchlists.lists.some((list) => list.id === requestedListId)
        ? requestedListId
        : undefined
    if (requested !== undefined) return requested
    if (selectedListId !== undefined && watchlists.lists.some((list) => list.id === selectedListId))
      return selectedListId
    return watchlists.lists[0]?.id
  }, [requestedListId, selectedListId, watchlists.lists])

  if (watchlists.pending || contracts.pending) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-100/80 p-4 text-sm text-slate-500">
        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <Spinner size="2" /> 正在加载机会扫描…
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen min-w-0 bg-slate-100/80 p-2 sm:p-4">
      <div className="mx-auto flex h-[calc(100dvh-1rem)] min-w-0 max-w-[1800px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_12px_40px_-24px_rgba(15,23,42,0.35)] sm:h-[calc(100dvh-2rem)] sm:rounded-2xl">
        <OpportunityPanel
          standalone
          lists={watchlists.lists}
          activeListId={activeListId}
          onListSelect={setSelectedListId}
          contracts={contracts.items}
          symbol=""
          onSelect={() => {}}
          feed={opportunityFeed}
          onClose={() => {}}
        />
      </div>
    </main>
  )
}
