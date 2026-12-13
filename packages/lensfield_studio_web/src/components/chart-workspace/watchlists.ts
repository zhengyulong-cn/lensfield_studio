import type { Watchlist } from './types'
export type { Watchlist } from './types'
export type ContractRef = { exchange: string; contract: string }
export type ContractInfo = ContractRef & { contractName: string }
export function firstWatchlistSymbol(lists: Watchlist[]): string {
  return lists.find((list) => list.symbols.length > 0)?.symbols[0] ?? ''
}
export const contractKey = (ref: ContractRef) => JSON.stringify([ref.exchange, ref.contract])
export function contractRef(key: string): ContractRef {
  const [exchange, contract] = JSON.parse(key) as [string, string]
  return { exchange, contract }
}
export function contractLabel(key: string): string {
  try {
    const ref = contractRef(key)
    return typeof ref.contract === 'string' ? ref.contract : key
  } catch {
    return key
  }
}
export function decodeWatchlists(
  rows: { id: number; name: string; contracts: ContractRef[] }[],
): Watchlist[] {
  return rows.map(({ contracts, ...row }) => ({ ...row, symbols: contracts.map(contractKey) }))
}
