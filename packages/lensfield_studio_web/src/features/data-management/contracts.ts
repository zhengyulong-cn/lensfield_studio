import { contractKey } from '../../components/chart-workspace/watchlists.ts'

const contractOrder = new Intl.Collator('en', { numeric: true })

export type ContractReference = { exchange: string; contract: string }
export type Instrument = ContractReference & {
  contractName: string
  price_tick: string | number | null
  tick_value: string | number | null
}
export type KlineStats = ContractReference & {
  count: number
  first: string | null
  last: string | null
  realtime_enabled: boolean | null
  contractName?: string | null
  price_tick?: string | number | null
  tick_value?: string | number | null
}
export type Watchlist = { id: number; name: string; contracts: ContractReference[] }
export type ManagedContract = ContractReference & {
  name: string
  priceTick: string | number | null
  tickValue: string | number | null
  count: number
  first: string | null
  last: string | null
  realtimeEnabled: boolean
  hasInstrument: boolean
}

/** Join the catalogue, stored K-line summaries and watchlist-only contracts. */
export function mergeContracts(
  instruments: Instrument[],
  stats: KlineStats[],
  lists: Watchlist[],
): ManagedContract[] {
  const rows = new Map<string, ManagedContract>()
  const ensure = (ref: ContractReference) => {
    const key = contractKey(ref)
    let row = rows.get(key)
    if (!row) {
      row = {
        exchange: ref.exchange,
        contract: ref.contract,
        name: '',
        priceTick: null,
        tickValue: null,
        count: 0,
        first: null,
        last: null,
        realtimeEnabled: false,
        hasInstrument: false,
      }
      rows.set(key, row)
    }
    return row
  }
  for (const item of instruments)
    Object.assign(ensure(item), {
      name: item.contractName,
      priceTick: item.price_tick,
      tickValue: item.tick_value,
      hasInstrument: true,
    })
  for (const item of stats) {
    const row = ensure(item)
    Object.assign(row, {
      count: item.count,
      first: item.first,
      last: item.last,
      realtimeEnabled: item.count > 0 && item.realtime_enabled === true,
      hasInstrument: row.hasInstrument || item.realtime_enabled != null,
      name: row.name || item.contractName || '',
      priceTick: row.priceTick ?? item.price_tick ?? null,
      tickValue: row.tickValue ?? item.tick_value ?? null,
    })
  }
  for (const list of lists) for (const item of list.contracts) ensure(item)
  return [...rows.values()].sort(
    (a, b) => a.exchange.localeCompare(b.exchange) || contractOrder.compare(a.contract, b.contract),
  )
}

export function filterContracts(
  rows: ManagedContract[],
  search: string,
  onlyWithKlines: boolean,
  watchlistSymbols: string[] | null,
): ManagedContract[] {
  const term = search.trim().toLocaleLowerCase()
  const symbols = watchlistSymbols === null ? null : new Set(watchlistSymbols)
  return rows.filter(
    (row) =>
      (!term ||
        row.name.toLowerCase().includes(term) ||
        (term.includes('.') ? `${row.exchange}.${row.contract}` : row.contract)
          .toLowerCase()
          .includes(term)) &&
      (!onlyWithKlines || row.count > 0) &&
      (!symbols || symbols.has(contractKey(row))),
  )
}

export function selectionState(keys: string[], selected: Set<string>) {
  const count = keys.filter((key) => selected.has(key)).length
  const checked = count === 0 ? false : count === keys.length ? true : 'indeterminate'
  return { count, checked } as const
}

export function toggleSelection(selected: Set<string>, keys: string[], checked: boolean) {
  const next = new Set(selected)
  for (const key of keys) {
    if (checked) next.add(key)
    else next.delete(key)
  }
  return next
}
