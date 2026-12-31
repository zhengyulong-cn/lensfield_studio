import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { request as apiRequest } from '../../apis/request'
import { contractKey, contractRef } from '../../components/chart-workspace/watchlists'
import { mergeContracts, type Instrument, type KlineStats, type Watchlist } from './contracts'

const statsKey = ['market-data', 'contracts']
const emptyLists: Watchlist[] = []
type Notice = { message: string; failures?: string[] }
export type SyncJob = {
  id: string
  kind: 'catalogue' | 'klines'
  status: 'running' | 'completed' | 'failed' | 'interrupted'
  phase: string
  total: number | null
  processed: number
  succeeded: number
  failed: number
  current: string | null
  failures: string[]
  error: string | null
}
type Operation =
  | { type: 'catalogue' }
  | { type: 'delete'; key: string }
  | { type: 'update'; keys: string[] }

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  return apiRequest<T>(`/${path}`, {
    ...options,
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
  })
}

function contractPath(key: string) {
  const { exchange, contract } = contractRef(key)
  return `market-data/contracts/${encodeURIComponent(exchange)}/${encodeURIComponent(contract)}`
}

export function useMarketData() {
  const client = useQueryClient()
  const catalogue = useQuery({
    queryKey: ['futures-contracts', 'management'],
    queryFn: ({ signal }) => request<Instrument[]>('futures/contracts', { signal }),
  })
  const stats = useQuery({
    queryKey: statsKey,
    queryFn: ({ signal }) => request<KlineStats[]>('market-data/contracts', { signal }),
  })
  const lists = useQuery({
    queryKey: ['watchlists', 'management'],
    queryFn: ({ signal }) => request<Watchlist[]>('market-data/watchlist-contracts', { signal }),
  })
  const queries = [catalogue, stats, lists]
  const rows = useMemo(
    () =>
      catalogue.data && stats.data && lists.data
        ? mergeContracts(catalogue.data, stats.data, lists.data)
        : [],
    [catalogue.data, stats.data, lists.data],
  )

  const [notice, setNotice] = useState<Notice | null>(null)
  const [saving, setSaving] = useState<Record<string, boolean>>({})
  const jobs = useQuery({
    queryKey: ['market-data', 'sync-job'],
    queryFn: async ({ signal }) =>
      (await request<{ job: SyncJob | null }>('market-data/sync-jobs/latest', { signal })).job,
    refetchInterval: 1500,
  })
  const seenCompleted = useRef<string | null>(null)
  useEffect(() => {
    const job = jobs.data
    if (!job || job.status === 'running' || seenCompleted.current === job.id) return
    seenCompleted.current = job.id
    void client.invalidateQueries({ queryKey: statsKey })
    void client.invalidateQueries({ queryKey: ['futures-contracts'] })
  }, [jobs.data, client])
  const operation = useMutation({
    onMutate: () => {
      setNotice(null)
    },
    mutationFn: async (action: Operation): Promise<Notice> => {
      if (action.type === 'delete') {
        const { deleted } = await request<{ deleted: number }>(contractPath(action.key), {
          method: 'DELETE',
        })
        await client.invalidateQueries({ queryKey: statsKey })
        return { message: `已删除 ${contractRef(action.key).contract} 的 ${deleted} 根 K 线` }
      }
      await client.cancelQueries({ queryKey: ['market-data', 'sync-job'] })
      const job = await request<SyncJob>('market-data/sync-jobs', {
        method: 'POST',
        body: JSON.stringify({
          kind: action.type === 'catalogue' ? 'catalogue' : 'klines',
          contracts: action.type === 'update' ? action.keys.map(contractRef) : [],
          data_length: 10000,
        }),
      })
      client.setQueryData(['market-data', 'sync-job'], job)
      return { message: '' }
    },
    onSuccess: (result) => {
      if (result.message) setNotice(result)
    },
    onError: (err) => {
      setNotice({ message: '操作失败', failures: [err.message] })
      void client.invalidateQueries({ queryKey: ['market-data', 'sync-job'] })
    },
  })

  async function setRealtime(key: string, enabled: boolean) {
    setSaving((current) => ({ ...current, [key]: enabled }))
    try {
      const result = await request<{ realtime_enabled: boolean }>(`${contractPath(key)}/realtime`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      })
      // A background read started before the PATCH must not overwrite its result.
      await client.cancelQueries({ queryKey: statsKey })
      client.setQueryData<KlineStats[]>(statsKey, (items) =>
        items?.map((item) =>
          contractKey(item) === key ? { ...item, realtime_enabled: result.realtime_enabled } : item,
        ),
      )
    } catch (err) {
      setNotice({
        message: `${contractRef(key).contract} 实时采集设置失败`,
        failures: [err instanceof Error ? err.message : '请重试'],
      })
      await client.invalidateQueries({ queryKey: statsKey })
    } finally {
      setSaving((current) => {
        const next = { ...current }
        delete next[key]
        return next
      })
    }
  }

  return {
    rows,
    lists: lists.data ?? emptyLists,
    loading: queries.some((q) => q.isPending),
    error: queries.find((q) => q.isError)?.error,
    retry: () => queries.filter((q) => q.isError).forEach((q) => void q.refetch()),
    action: operation.isPending ? operation.variables : null,
    run: operation.mutate,
    saving,
    setRealtime,
    job: jobs.data ?? null,
    jobError: jobs.error,
    notice,
    dismiss: () => setNotice(null),
  }
}
