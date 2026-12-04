export type Watchlist = { id: number; name: string; symbols: string[] }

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
