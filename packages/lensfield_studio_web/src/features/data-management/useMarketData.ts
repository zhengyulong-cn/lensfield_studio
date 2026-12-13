import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { contractKey, contractRef } from '../../components/chart-workspace/watchlists'
import { updateInBatches, type UpdateResult } from './batch-update'
import { mergeContracts, type Instrument, type KlineStats, type Watchlist } from './contracts'

const statsKey = ['market-data', 'contracts']
const emptyLists: Watchlist[] = []
type Notice = { message: string; failures?: string[] }
type Operation =
  | { type: 'catalogue' }
  | { type: 'delete'; key: string }
  | { type: 'update'; keys: string[] }

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1/${path}`, {
    ...options,
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const reason = body?.message ?? body?.detail
    throw new Error(typeof reason === 'string' ? reason : `请求失败（${response.status}）`)
  }
  return response.json()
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
  const [progress, setProgress] = useState(0)
  const [saving, setSaving] = useState<Record<string, boolean>>({})
  const operation = useMutation({
    onMutate: () => {
      setNotice(null)
      setProgress(0)
    },
    mutationFn: async (action: Operation): Promise<Notice> => {
      if (action.type === 'catalogue') {
        const { synced } = await request<{ synced: number }>('futures/contracts/sync', {
          method: 'POST',
        })
        await client.invalidateQueries({ queryKey: ['futures-contracts'] })
        return { message: `已同步 ${synced} 个合约` }
      }
      if (action.type === 'delete') {
        const { deleted } = await request<{ deleted: number }>(contractPath(action.key), {
          method: 'DELETE',
        })
        await client.invalidateQueries({ queryKey: statsKey })
        return { message: `已删除 ${contractRef(action.key).contract} 的 ${deleted} 根 K 线` }
      }
      const { succeeded, failures } = await updateInBatches(
        action.keys,
        async (contracts) => {
          const result = await request<{ processed_contracts: UpdateResult[] }>(
            'market-data/sync-batch',
            {
              method: 'POST',
              body: JSON.stringify({ contracts, data_length: 10000 }),
            },
          )
          return result.processed_contracts
        },
        setProgress,
      )
      await client.invalidateQueries({ queryKey: statsKey })
      return {
        message: failures.length
          ? `更新成功 ${succeeded} 个，失败 ${failures.length} 个`
          : action.keys.length === 1
            ? `${contractRef(action.keys[0]).contract} 的 K 线已更新`
            : `已更新 ${succeeded} 个合约的 K 线`,
        failures,
      }
    },
    onSuccess: setNotice,
    onError: (err) => setNotice({ message: '操作失败', failures: [err.message] }),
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
    progress,
    notice,
    dismiss: () => setNotice(null),
  }
}
