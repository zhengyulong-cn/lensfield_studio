import { queryOptions } from '@tanstack/react-query'
import { request } from '../../apis/request'
import type { Account, Trade } from './model'

export const accountsQuery = queryOptions({
  queryKey: ['accounts'],
  queryFn: ({ signal }) => request<Account[]>('/accounts', { signal }),
})
export const tradePath = (id: number) => `/accounts/${id}/trade-records`
export const tradesQuery = (id: number) =>
  queryOptions({
    queryKey: ['trade-records', id],
    queryFn: ({ signal }) => request<Trade[]>(tradePath(id), { signal }),
  })
