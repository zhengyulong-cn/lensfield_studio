export type Watchlist = { id: number; name: string; symbols: string[] }
export type ContractRef = { exchange: string; contract: string }
export type ContractInfo = ContractRef & { contractName: string }
export const contractKey = (ref: ContractRef) => JSON.stringify([ref.exchange, ref.contract])
export function contractRef(key: string): ContractRef {
  const [exchange, contract] = JSON.parse(key) as [string, string]
  return { exchange, contract }
}
export const contractLabel = (key: string) => contractRef(key).contract
export function decodeWatchlists(
  rows: { id: number; name: string; contracts: ContractRef[] }[],
): Watchlist[] {
  return rows.map(({ contracts, ...row }) => ({ ...row, symbols: contracts.map(contractKey) }))
}

export async function watchlistRequest<T>(path = '', options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1/watchlists${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(
      typeof body?.message === 'string' ? body.message : `请求失败（${response.status}）`,
    )
  }
  return response.status === 204 ? (undefined as T) : response.json()
}
