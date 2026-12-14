import { queryOptions, skipToken, useQuery } from '@tanstack/react-query'
import { request } from '../../apis/request'
import type { Position } from './model'

export const positionsQuery = queryOptions({
  queryKey: ['positions'],
  queryFn: ({ signal }) => request<Position[]>('/positions', { signal }),
  staleTime: 10_000,
})
export const alertsKey = ['position-alerts']
export const quoteKey = (symbol: string) => ['position-quote', symbol]
export type MarketSnapshot = { price: number | null; status: string; thirtyStatus?: string }

export function usePositionQuote(symbol: string) {
  return useQuery<MarketSnapshot>({
    queryKey: quoteKey(symbol),
    queryFn: skipToken,
  }).data
}
