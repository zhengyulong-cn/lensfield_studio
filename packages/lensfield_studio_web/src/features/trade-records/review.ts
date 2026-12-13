import { contractKey, contractRef } from '../../components/chart-workspace/watchlists.ts'
import type { ContractRef } from '../../components/chart-workspace/watchlists.ts'
import type { Contract } from '../../components/chart-workspace/types'
import type { Trade } from './model'

export function sortForReview(trades: Trade[]) {
  return [...trades].sort(
    (a, b) =>
      (b.close_time ?? '').localeCompare(a.close_time ?? '') ||
      b.open_time.localeCompare(a.open_time) ||
      b.id - a.id,
  )
}

/** Include expired contracts that only exist in the stored K-line catalogue. */
export function reviewSymbols(contracts: Contract[], stored: ContractRef[]) {
  const index = new Map<string, string | null>()
  const add = (code: string, symbol: string) => {
    const key = code.toLowerCase()
    if (!index.has(key)) index.set(key, symbol)
    else if (index.get(key)?.toLowerCase() !== symbol.toLowerCase()) index.set(key, null)
  }
  for (const item of [...contracts.map(({ symbol }) => contractRef(symbol)), ...stored]) {
    const symbol = contractKey(item)
    add(item.contract, symbol)
    add(`${item.exchange}.${item.contract}`, symbol)
  }
  return (code: string) => {
    const text = code.trim()
    const symbol = index.get(text.toLowerCase())
    if (symbol !== undefined) return symbol
    const match = /^([^.\s]+)\.([^.\s]+)$/.exec(text)
    return match ? contractKey({ exchange: match[1], contract: match[2] }) : undefined
  }
}
