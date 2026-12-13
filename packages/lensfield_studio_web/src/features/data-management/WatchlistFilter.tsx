import { BookmarkIcon, ChevronDownIcon } from '@radix-ui/react-icons'
import { Button, Checkbox, Popover } from '@radix-ui/themes'
import { contractKey, contractRef } from '../../components/chart-workspace/watchlists'
import { selectionState, toggleSelection, type Watchlist } from './contracts'

type Props = {
  lists: Watchlist[]
  value: string[] | null
  onChange: (keys: string[] | null) => void
}

export default function WatchlistFilter({ lists, value, onChange }: Props) {
  const groups = lists.map(({ id, name, contracts }) => ({
    id,
    name,
    keys: [...new Set(contracts.map(contractKey))],
  }))
  const keys = [...new Set(groups.flatMap((list) => list.keys))]
  const selected = new Set(value)
  const all = selectionState(keys, selected)

  function toggle(items: string[], checked: boolean) {
    const next = toggleSelection(selected, items, checked)
    onChange(next.size ? [...next] : null)
  }

  return (
    <Popover.Root>
      <Popover.Trigger>
        <Button
          type="button"
          variant={value ? 'soft' : 'surface'}
          color={value ? 'teal' : 'gray'}
          className="cursor-pointer! motion-safe:active:scale-[0.97]"
        >
          <BookmarkIcon />
          {value ? `自选合约 · ${all.count}` : '自选筛选'}
          <ChevronDownIcon />
        </Button>
      </Popover.Trigger>
      <Popover.Content
        width="390px"
        maxWidth="calc(100vw - 24px)"
        size="2"
        align="start"
        sideOffset={6}
        aria-label="筛选自选合约"
      >
        <div className="flex items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-900">
            <Checkbox
              color="teal"
              checked={all.checked}
              disabled={!keys.length}
              onCheckedChange={(checked) => toggle(keys, checked === true)}
            />
            全部自选合约
            <span className="text-xs font-normal text-slate-500 tabular-nums">
              {all.count} / {keys.length}
            </span>
          </label>
          <Button
            variant="ghost"
            size="1"
            color="teal"
            disabled={!value}
            onClick={() => onChange(null)}
          >
            清除筛选
          </Button>
        </div>
        <div className="mt-3 max-h-[min(50dvh,400px)] divide-y divide-slate-100 overflow-y-auto overscroll-contain border-t border-slate-100">
          {groups.map((list) => {
            const { count, checked } = selectionState(list.keys, selected)
            return (
              <div key={list.id} className="py-3 last:pb-0">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                  <Checkbox
                    color="teal"
                    checked={checked}
                    disabled={!list.keys.length}
                    onCheckedChange={(value) => toggle(list.keys, value === true)}
                  />
                  <span className="min-w-0 truncate">{list.name}</span>
                  <span className="ml-auto text-xs font-normal text-slate-500 tabular-nums">
                    {count} / {list.keys.length}
                  </span>
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1 pl-5">
                  {list.keys.map((key) => {
                    const { exchange, contract } = contractRef(key)
                    return (
                      <label
                        key={key}
                        className="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-xs text-slate-600 hover:bg-slate-50 has-[[data-state=checked]]:bg-teal-50 has-[[data-state=checked]]:text-teal-800"
                      >
                        <Checkbox
                          color="teal"
                          size="1"
                          checked={selected.has(key)}
                          onCheckedChange={(value) => toggle([key], value === true)}
                        />
                        {exchange}.{contract}
                      </label>
                    )
                  })}
                </div>
              </div>
            )
          })}
          {!keys.length && <p className="pt-4 text-center text-sm text-slate-500">暂无自选合约</p>}
        </div>
      </Popover.Content>
    </Popover.Root>
  )
}
