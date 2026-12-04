import { useEffect, useMemo, useState } from 'react'
import { Checkbox, CheckboxGroup } from '@radix-ui/themes'

type Contract = { symbol: string; count: number; first: string; last: string }
type Watchlist = { id: number; name: string; symbols: string[] }
type Result = { symbol: string; processed?: number; error?: string }

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1/market-data${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  const body = await response.json().catch(() => null)
  if (!response.ok)
    throw new Error(
      typeof body?.message === 'string' ? body.message : `请求失败（${response.status}）`,
    )
  return body as T
}

export default function DataManagement() {
  const [symbol, setSymbol] = useState('')
  const [dataLength, setDataLength] = useState(1000)
  const [contracts, setContracts] = useState<Contract[]>([])
  const [lists, setLists] = useState<Watchlist[]>([])
  const [selectedLists, setSelectedLists] = useState<number[]>([])
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function refresh() {
    const [saved, available] = await Promise.all([
      request<Contract[]>('/contracts'),
      request<Watchlist[]>('/watchlist-contracts'),
    ])
    setContracts(saved)
    setLists(available)
  }
  useEffect(() => {
    void refresh().catch((err: Error) => setError(err.message))
  }, [])
  const availableSymbols = useMemo(
    () =>
      [
        ...new Set(
          lists.filter((list) => selectedLists.includes(list.id)).flatMap((list) => list.symbols),
        ),
      ].sort(),
    [lists, selectedLists],
  )
  const activeSelection = selectedSymbols.filter((value) => availableSymbols.includes(value))

  function toggleList(list: Watchlist, checked: boolean) {
    if (checked) {
      setSelectedLists((current) => (current.includes(list.id) ? current : [...current, list.id]))
      setSelectedSymbols((current) => [...new Set([...current, ...list.symbols])])
    } else {
      const remaining = lists.filter(
        (item) => item.id !== list.id && selectedLists.includes(item.id),
      )
      const retained = new Set(remaining.flatMap((item) => item.symbols))
      setSelectedLists((current) => current.filter((id) => id !== list.id))
      setSelectedSymbols((current) =>
        current.filter((symbol) => !list.symbols.includes(symbol) || retained.has(symbol)),
      )
    }
  }

  async function syncSymbols(values: string[], label: string) {
    if (!values.length) {
      setError('请至少选择一个合约')
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await request<{ processed_symbols: Result[] }>('/sync-batch', {
        method: 'POST',
        body: JSON.stringify({ symbols: values, data_length: dataLength }),
      })
      const failed = result.processed_symbols.filter((item) => item.error)
      setMessage(
        `${label}完成：${result.processed_symbols.length - failed.length} 个成功${failed.length ? `，${failed.length} 个失败` : ''}。`,
      )
      if (failed.length) setError(failed.map((item) => `${item.symbol}: ${item.error}`).join('；'))
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '同步失败。')
    } finally {
      setBusy(false)
    }
  }
  async function remove(value: string) {
    if (!window.confirm(`删除 ${value} 的全部 5 分钟 K 线？`)) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await request<{ deleted: number }>(`/contracts/${encodeURIComponent(value)}`, {
        method: 'DELETE',
      })
      setMessage(`${value} 已删除 ${result.deleted} 根 K 线。`)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败。')
    } finally {
      setBusy(false)
    }
  }
  async function update(value: string) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await request<{ processed: number }>(
        `/contracts/${encodeURIComponent(value)}/update`,
        { method: 'POST' },
      )
      setMessage(`${value} 已更新到最新，处理 ${result.processed} 根 K 线。`)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新失败。')
    } finally {
      setBusy(false)
    }
  }
  async function syncSingle(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await syncSymbols([symbol.trim()], '单合约同步')
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-12">
      <p className="text-xs font-semibold tracking-widest text-teal-700">MARKET DATA</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">K线数据管理</h1>
      <p className="mt-3 text-sm text-slate-500">
        按合约同步最近的 5 分钟 K 线，重复同步会更新已有数据。
      </p>
      <section className="mt-8 rounded-xl border border-slate-200 p-6">
        <h2 className="text-lg font-semibold">批量同步自选合约</h2>
        <p className="mt-2 text-sm text-slate-500">
          勾选自选列表将选中其中的全部合约，也可以单独调整；重复合约只显示一次。
        </p>
        <div className="mt-4 flex flex-wrap gap-4">
          {lists.map((list) => {
            const selectedCount = selectedLists.includes(list.id)
              ? list.symbols.filter((symbol) => activeSelection.includes(symbol)).length
              : 0
            const checked =
              selectedCount === 0
                ? false
                : selectedCount === list.symbols.length
                  ? true
                  : 'indeterminate'
            return (
              <label key={list.id} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={checked}
                  disabled={!list.symbols.length}
                  onCheckedChange={(value) => toggleList(list, value === true)}
                />
                {list.name}（{list.symbols.length}）
              </label>
            )
          })}
          {!lists.length && <span className="text-sm text-slate-500">暂无自选列表</span>}
        </div>
        <CheckboxGroup.Root
          value={activeSelection}
          onValueChange={setSelectedSymbols}
          className="mt-4 !flex-row flex-wrap !gap-4"
          aria-label="选择要同步的合约"
        >
          {availableSymbols.map((value) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <CheckboxGroup.Item value={value} />
              {value}
            </label>
          ))}
          {selectedLists.length > 0 && !availableSymbols.length && (
            <span className="text-sm text-slate-500">所选列表暂无合约</span>
          )}
        </CheckboxGroup.Root>
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setSelectedSymbols(availableSymbols)}
            className="text-sm text-teal-700"
          >
            全选合约
          </button>
          <button
            type="button"
            onClick={() => setSelectedSymbols([])}
            className="text-sm text-slate-500"
          >
            清空
          </button>
          <button
            disabled={busy || !activeSelection.length}
            onClick={() => void syncSymbols(activeSelection, '批量同步')}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy ? '处理中…' : `同步已选（${activeSelection.length}）`}
          </button>
        </div>
      </section>
      <form
        onSubmit={syncSingle}
        className="mt-6 grid gap-4 rounded-xl border border-slate-200 p-6 sm:grid-cols-3"
      >
        <label className="text-sm font-medium">
          单个合约
          <input
            required
            value={symbol}
            onChange={(event) => setSymbol(event.target.value)}
            placeholder="例如 DCE.jm2701"
            className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="text-sm font-medium">
          获取最近条数（单个及批量）
          <input
            required
            type="number"
            min={1}
            max={10000}
            value={dataLength}
            onChange={(event) => setDataLength(Number(event.target.value))}
            className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2"
          />
        </label>
        <button
          disabled={busy}
          className="self-end rounded-md bg-slate-800 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          同步单个合约
        </button>
      </form>
      {message && (
        <p role="status" className="mt-4 text-sm text-teal-700">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}
      <section className="mt-10">
        <h2 className="text-lg font-semibold">已同步合约</h2>
        <p className="mt-1 text-sm text-slate-500">
          更新会获取该合约可用的最新 K 线；删除会移除该合约的 5 分钟数据。
        </p>
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-4">合约</th>
                <th className="p-4">数量</th>
                <th className="p-4">最早</th>
                <th className="p-4">最新</th>
                <th className="p-4">操作</th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((item) => (
                <tr key={item.symbol} className="border-t border-slate-100">
                  <td className="p-4 font-medium">{item.symbol}</td>
                  <td className="p-4">{item.count}</td>
                  <td className="p-4">
                    {new Date(item.first).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}
                  </td>
                  <td className="p-4">
                    {new Date(item.last).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}
                  </td>
                  <td className="p-4">
                    <button
                      disabled={busy}
                      onClick={() => void update(item.symbol)}
                      className="mr-3 text-teal-700 hover:underline disabled:opacity-50"
                    >
                      更新
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void remove(item.symbol)}
                      className="text-red-700 hover:underline disabled:opacity-50"
                    >
                      删除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!contracts.length && <p className="p-6 text-sm text-slate-500">暂无已同步数据。</p>}
        </div>
      </section>
    </main>
  )
}
