import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import {
  contractKey,
  contractRef,
  decodeWatchlists,
} from '../../components/chart-workspace/watchlists'
import type {
  ContractData,
  Quote,
  ScanSignals,
  WatchlistCommand,
  WatchlistData,
} from '../../components/chart-workspace/types'

export function useContracts(): ContractData {
  const query = useQuery({
    queryKey: ['futures-contracts', 'workspace'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/v1/futures/contracts', { signal })
      if (!response.ok) throw new Error('获取合约列表失败')
      const rows: { exchange: string; contract: string; contractName: string }[] =
        await response.json()
      return rows.map((row) => ({ symbol: contractKey(row), name: row.contractName }))
    },
    staleTime: 5 * 60 * 1000,
  })
  return {
    items: query.data ?? [],
    pending: query.isPending,
    error: query.isError,
    retry: () => {
      void query.refetch()
    },
  }
}

async function watchlistRequest<T>(path = '', options?: RequestInit): Promise<T> {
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

export function subscribeQuotes(
  symbols: string[],
  onQuote: (symbol: string, quote: Quote) => void,
): () => void {
  const sockets = new Map<string, WebSocket>()
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  let stopped = false
  function connect(code: string) {
    if (stopped) return
    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(
      `${scheme}//${location.host}/api/v1/futures/stream?${new URLSearchParams({ ...contractRef(code), interval_seconds: '300' })}`,
    )
    sockets.set(code, socket)
    socket.onopen = () => {
      if (stopped) socket.close()
    }
    socket.onmessage = (event) => {
      if (stopped) return
      try {
        const data = JSON.parse(event.data)
        if (
          (data.type !== 'tick' && data.type !== 'quote') ||
          typeof data.last_price !== 'number' ||
          !Number.isFinite(data.last_price)
        )
          return
        const preClose =
          typeof data.pre_close === 'number' &&
          Number.isFinite(data.pre_close) &&
          data.pre_close > 0
            ? data.pre_close
            : null
        onQuote(code, { price: data.last_price, preClose, time: data.time })
      } catch {
        return
      }
    }
    socket.onclose = () => {
      if (!stopped)
        timers.set(
          code,
          setTimeout(() => {
            timers.delete(code)
            connect(code)
          }, 3000),
        )
    }
  }
  symbols.forEach(connect)
  return () => {
    stopped = true
    timers.forEach(clearTimeout)
    sockets.forEach((socket) => {
      if (socket.readyState === WebSocket.OPEN) socket.close()
    })
  }
}

export function useWatchlists(): WatchlistData & { pending: boolean } {
  const queryClient = useQueryClient()
  const [error, setError] = useState('')
  const query = useQuery({
    queryKey: ['watchlists'],
    queryFn: async () => decodeWatchlists(await watchlistRequest()),
  })
  const change = useCallback(
    async (command: WatchlistCommand) => {
      setError('')
      try {
        let path = '',
          method = 'POST',
          body: object | undefined
        switch (command.type) {
          case 'create':
            body = { name: command.name }
            break
          case 'rename':
            path = `/${command.id}`
            method = 'PUT'
            body = { name: command.name }
            break
          case 'delete':
            path = `/${command.id}`
            method = 'DELETE'
            break
          case 'add':
            path = `/${command.id}/items`
            body = contractRef(command.symbol)
            break
          case 'remove': {
            const ref = contractRef(command.symbol)
            path = `/${command.id}/items/${encodeURIComponent(ref.exchange)}/${encodeURIComponent(ref.contract)}`
            method = 'DELETE'
            break
          }
          case 'move':
            path = `/${command.id}/move`
            body = { ...contractRef(command.symbol), target_list_id: command.targetListId }
            break
          case 'reorder':
            path = `/${command.id}/move`
            body = { ...contractRef(command.symbol), target_index: command.targetIndex }
            break
        }
        await watchlistRequest(path, { method, body: body ? JSON.stringify(body) : undefined })
      } catch (err) {
        setError(err instanceof Error ? err.message : '操作失败')
      } finally {
        await queryClient.invalidateQueries({ queryKey: ['watchlists'] })
      }
    },
    [queryClient],
  )
  return {
    lists: query.data ?? [],
    pending: query.isPending,
    error: error || (query.isError ? '自选列表加载失败，请检查后端连接。' : ''),
    change,
    subscribeQuotes,
  }
}

export const scanSignals: ScanSignals = async (watchlistId) => {
  const response = await fetch('/api/v1/signals/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ watchlist_id: watchlistId }),
  })
  const result = await response.json()
  if (!response.ok)
    throw new Error(typeof result.message === 'string' ? result.message : '扫描失败')
  return result.results
}
