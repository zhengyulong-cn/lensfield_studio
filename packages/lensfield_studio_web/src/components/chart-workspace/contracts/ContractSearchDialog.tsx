import { CheckIcon, Cross2Icon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import { IconAction } from '../controls'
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
          <IconAction label="关闭搜索" onClick={close}>
            <Cross2Icon />
          </IconAction>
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
            color="teal"
            placeholder="输入合约名称或代码"
            size="3"
          >
            <TextField.Slot>
              <MagnifyingGlassIcon width={18} height={18} />
            </TextField.Slot>
          </TextField.Root>
        </div>
        <div
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain border-t border-slate-100 p-2 [scrollbar-width:thin]"
          aria-live="polite"
        >
          {contractData.pending && (
            <p role="status" className="px-3 py-6 text-center text-sm text-slate-500">
              正在加载合约…
            </p>
          )}
          {contractData.error && !contracts.length && (
            <div role="alert" className="px-3 py-6 text-center text-sm text-slate-500">
              合约加载失败。{' '}
              <button
                type="button"
                onClick={() => contractData.retry()}
                className="text-teal-700 underline underline-offset-2"
              >
                重试
              </button>
            </div>
          )}
          {!contractData.pending && !contractData.error && contracts.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-slate-500">
              暂无合约数据，请先同步合约列表。
            </p>
          )}
          {contracts.length > 0 && !term && (
            <p className="px-3 py-6 text-center text-sm text-slate-500">
              输入名称或代码，点击匹配的合约切换图表。
            </p>
          )}
          {contracts.length > 0 && term && results.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-slate-500">没有找到匹配的合约</p>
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
                aria-current={key === symbol ? 'true' : undefined}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left text-sm! text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-600 aria-current:bg-teal-50"
              >
                <span className="flex min-w-0 items-center gap-3">
                  {name && name !== code && <span className="truncate font-medium">{name}</span>}
                  <span className="font-mono text-[13px] text-slate-600">{code}</span>
                </span>
                {key === symbol && (
                  <span className="flex shrink-0 items-center gap-1 text-xs text-teal-700">
                    <CheckIcon />
                    当前合约
                  </span>
                )}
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
