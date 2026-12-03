import { useEffect, useState } from 'react'

type Contract = { symbol: string; count: number; first: string; last: string }
type SyncResult = { symbol: string; processed: number }

export default function DataManagement() {
  const [symbol, setSymbol] = useState('')
  const [dataLength, setDataLength] = useState(1000)
  const [contracts, setContracts] = useState<Contract[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function refresh() {
    const response = await fetch('/api/v1/market-data/contracts')
    if (!response.ok) throw new Error('无法读取已同步合约，请检查后端和数据库。')
    setContracts(await response.json())
  }

  useEffect(() => { void refresh().catch((err: Error) => setError(err.message)) }, [])

  async function sync(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/api/v1/market-data/sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: symbol.trim(), data_length: dataLength }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(typeof result.message === 'string' ? result.message : '同步失败，请检查输入和后端日志。')
      const data = result as SyncResult
      setMessage(`${data.symbol} 同步完成，处理 ${data.processed} 根已结束的 5 分钟 K 线。`)
      await refresh()
    } catch (err) { setError(err instanceof Error ? err.message : '同步失败。') }
    finally { setBusy(false) }
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-12">
      <p className="text-xs font-semibold tracking-widest text-teal-700">MARKET DATA</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">数据管理</h1>
      <p className="mt-3 text-sm text-slate-500">按合约同步最近的 5 分钟 K 线。重复同步会更新已有数据。</p>
      <form onSubmit={sync} className="mt-8 grid gap-4 rounded-xl border border-slate-200 p-6 sm:grid-cols-3">
        <label className="text-sm font-medium">合约代码<input required value={symbol} onChange={e => setSymbol(e.target.value)} placeholder="例如 DCE.jm2701" className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2" /></label>
        <label className="text-sm font-medium">获取最近条数<input required type="number" min={1} max={10000} value={dataLength} onChange={e => setDataLength(Number(e.target.value))} className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2" /></label>
        <div className="sm:col-span-3"><button disabled={busy} className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? '正在同步…' : '同步 5 分钟 K 线'}</button><p className="mt-3 text-xs text-slate-500">从最新 K 线向前获取，最多 10000 根；只保存名义结束时间已过的 K 线，实际可获得数量由天勤决定。</p></div>
      </form>
      {message && <p role="status" className="mt-4 text-sm text-teal-700">{message}</p>}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      <section className="mt-10"><h2 className="text-lg font-semibold">已同步合约</h2><p className="mt-1 text-sm text-slate-500">时间为 K 线结束时间，列表不代表区间内没有缺口。</p>
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-4">合约</th><th className="p-4">数量</th><th className="p-4">最早</th><th className="p-4">最新</th></tr></thead><tbody>{contracts.map(item => <tr key={item.symbol} className="border-t border-slate-100"><td className="p-4 font-medium">{item.symbol}</td><td className="p-4">{item.count}</td><td className="p-4">{new Date(item.first).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}</td><td className="p-4">{new Date(item.last).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}</td></tr>)}</tbody></table>{contracts.length === 0 && <p className="p-6 text-sm text-slate-500">暂无已同步数据。</p>}</div>
      </section>
    </main>
  )
}
