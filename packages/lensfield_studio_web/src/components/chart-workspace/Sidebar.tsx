import { useState } from 'react'
import type { FormEvent } from 'react'

export type Contract = { symbol: string; name: string }

type Props = {
  contracts: Contract[]
  symbol: string
  open: boolean
  onToggle: () => void
  onSelect: (symbol: string) => void
  onAdd: (symbol: string) => void
}

export default function Sidebar({ contracts, symbol, open, onToggle, onSelect, onAdd }: Props) {
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const visibleContracts = contracts.filter((item) =>
    `${item.name} ${item.symbol}`.toLowerCase().includes(search.trim().toLowerCase()),
  )

  function addSymbol(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = draft.trim()
    if (!value || /\s/.test(value)) return
    onAdd(value)
    setDraft('')
    setSearch('')
  }

  return (
    <>
      {open && (
        <aside
          aria-label="合约列表"
          className="absolute inset-y-0 right-11 z-10 flex w-[min(18rem,calc(100%-2.75rem))] flex-col border-l border-slate-200 bg-white shadow-lg shadow-slate-900/5 md:static md:w-72 md:shrink-0 md:shadow-none"
        >
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 px-4">
            <h2 className="border-b-2 border-indigo-600 py-3 text-sm font-semibold text-slate-900">
              自选合约
            </h2>
            <button
              type="button"
              onClick={onToggle}
              className="rounded px-2 py-1 text-lg text-slate-400 hover:bg-slate-100"
              aria-label="关闭合约列表"
            >
              ×
            </button>
          </div>
          <div className="px-3 py-3">
            <label htmlFor="contract-search" className="sr-only">
              搜索合约
            </label>
            <input
              id="contract-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索代码 / 名称"
              className="h-8 w-full rounded border border-slate-300 px-3 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 px-4 pb-2 text-xs text-slate-500">
            <span>全部合约</span>
            <span>{visibleContracts.length}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto py-1">
            {visibleContracts.map((item) => (
              <button
                key={item.symbol}
                type="button"
                onClick={() => onSelect(item.symbol)}
                aria-current={symbol === item.symbol ? 'true' : undefined}
                className={`flex w-full items-center justify-between border-l-2 px-4 py-3 text-left text-sm ${symbol === item.symbol ? 'border-indigo-500 bg-indigo-50 text-slate-900' : 'border-transparent text-slate-700 hover:bg-slate-50'}`}
              >
                <span>{item.name}</span>
                <span className="text-xs text-slate-500">{item.symbol}</span>
              </button>
            ))}
            {visibleContracts.length === 0 && (
              <p className="px-4 py-5 text-xs text-slate-400">没有匹配的合约</p>
            )}
          </div>
          <form onSubmit={addSymbol} className="border-t border-slate-200 p-3">
            <label htmlFor="contract-add" className="mb-2 block text-xs text-slate-500">
              添加合约代码
            </label>
            <div className="flex gap-2">
              <input
                id="contract-add"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                required
                pattern="\S+"
                placeholder="例如 SHFE.cu2701"
                className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1.5 text-xs outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="rounded border border-slate-300 px-3 text-xs text-slate-700 hover:bg-slate-50"
              >
                添加
              </button>
            </div>
          </form>
        </aside>
      )}
      <aside
        aria-label="侧边工具栏"
        className="z-10 w-11 shrink-0 border-l border-slate-200 bg-[#f8f9fb]"
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label="自选合约"
          className={`mt-1 flex w-full flex-col items-center gap-1 border-l-2 py-2 text-[10px] ${open ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-transparent text-slate-500 hover:bg-slate-100'}`}
        >
          <span aria-hidden="true" className="text-lg leading-none">
            ☆
          </span>
          自选
        </button>
      </aside>
    </>
  )
}
