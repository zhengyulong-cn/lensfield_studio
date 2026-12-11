import { Dialog, TextField } from '@radix-ui/themes'
import { useState } from 'react'
import type { Contract } from '../watchlist/Sidebar'
import { contractLabel } from '../watchlists'
import type { ContractData } from '../types'

type Props = {
  open: boolean
  onClose: () => void
  onSelect: (symbol: string) => void
  contracts: Contract[]
  contractData: ContractData
  symbol: string
}

export default function ContractSearchDialog({
  open,
  onClose,
  onSelect,
  contracts,
  contractData,
  symbol,
}: Props) {
  const [search, setSearch] = useState('')
  const term = search.trim().toLowerCase()
  const results = term
    ? contracts.filter((item) => {
        return `${item.symbol} ${contractLabel(item.symbol)} ${item.name}`
          .toLowerCase()
          .includes(term)
      })
    : []

  function close() {
    setSearch('')
    onClose()
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) close()
      }}
    >
      <Dialog.Content
        align="start"
        aria-describedby={undefined}
        className="contract-search-dialog flex max-h-[min(36rem,75vh)] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-xl ring-1 ring-slate-900/10"
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <Dialog.Title className="mb-0! text-base font-semibold text-slate-900">
            搜索合约
          </Dialog.Title>
          <button
            type="button"
            onClick={close}
            aria-label="关闭搜索"
            className="rounded px-2 py-1 text-xl leading-none text-slate-400 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            ×
          </button>
        </div>
        <div className="px-5 pb-4">
          <label htmlFor="contract-search" className="sr-only">
            搜索合约代码
          </label>
          <TextField.Root
            id="contract-search"
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="输入合约代码，例如 jm2701"
            size="3"
          />
        </div>
        <div
          className="min-h-40 min-w-0 flex-1 overflow-y-auto border-t border-slate-100 py-2"
          aria-live="polite"
        >
          {contractData.pending && (
            <p role="status" className="px-5 py-5 text-sm text-slate-500">
              正在加载合约…
            </p>
          )}
          {contractData.error && !contracts.length && (
            <div role="alert" className="px-5 py-5 text-sm text-slate-500">
              合约加载失败。{' '}
              <button
                type="button"
                onClick={() => contractData.retry()}
                className="text-indigo-700 underline underline-offset-2"
              >
                重试
              </button>
            </div>
          )}
          {!contractData.pending && !contractData.error && contracts.length === 0 && (
            <p className="px-5 py-5 text-sm text-slate-500">暂无合约数据，请先同步合约列表。</p>
          )}
          {contracts.length > 0 && !term && (
            <p className="px-5 py-5 text-sm text-slate-500">输入合约代码，查找并切换图表。</p>
          )}
          {contracts.length > 0 && term && results.length === 0 && (
            <p className="px-5 py-5 text-sm text-slate-500">没有找到匹配的合约</p>
          )}
          {results.map((contract) => {
            const key = contract.symbol
            const code = contractLabel(key)
            const name = contract.name
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  onSelect(key)
                  close()
                }}
                className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left text-sm text-slate-800 hover:bg-slate-50 focus-visible:bg-indigo-50 focus-visible:outline-none"
              >
                <span>
                  {name && name !== code ? (
                    <>
                      <span className="font-medium">{name}</span>
                      <span className="ml-2 text-xs text-slate-500">{code}</span>
                    </>
                  ) : (
                    code
                  )}
                </span>
                {key === symbol && <span className="text-xs text-indigo-700">当前合约</span>}
              </button>
            )
          })}
          {contractData.error && contracts.length > 0 && (
            <p role="status" className="px-5 py-2 text-xs text-amber-700">
              更新失败，当前显示缓存结果。
            </p>
          )}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  )
}
