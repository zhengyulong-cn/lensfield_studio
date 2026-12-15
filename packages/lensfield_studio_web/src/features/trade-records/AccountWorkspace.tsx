import { useState, type ComponentType } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, DropdownMenu, Select, Spinner } from '@radix-ui/themes'
import {
  ChevronDownIcon,
  GearIcon,
  IdCardIcon,
  Pencil1Icon,
  PersonIcon,
  PlusIcon,
  TrashIcon,
} from '@radix-ui/react-icons'
import ConfirmDialog from '../../components/ConfirmDialog'
import { request } from '../../apis/request'
import AccountDialog from './AccountDialog'
import { press } from './FormDialog'
import { accountsQuery, tradesQuery } from './api'
import type { Account } from './model'

export function ErrorNotice({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center justify-center gap-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700"
    >
      {error.message}
      {retry && (
        <Button size="1" color="red" variant="soft" onClick={retry}>
          重试
        </Button>
      )}
    </div>
  )
}

export function Loading() {
  return (
    <div
      role="status"
      className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-500"
    >
      <Spinner />
      正在加载…
    </div>
  )
}

export default function AccountWorkspace({
  title,
  content: Content,
}: {
  title: string
  content: ComponentType<{ account: Account }>
}) {
  const client = useQueryClient()
  const query = useQuery(accountsQuery)
  const [selected, setSelected] = useState<number>()
  const [editor, setEditor] = useState<Account | 'create' | null>(null)
  const [deleting, setDeleting] = useState<Account | null>(null)
  const accounts = query.data ?? []
  const account = accounts.find((item) => item.id === selected) ?? accounts[0]
  const remove = useMutation({
    mutationFn: (id: number) => request<void>(`/accounts/${id}`, { method: 'DELETE' }),
    onSuccess: async (_, id) => {
      await client.invalidateQueries({ queryKey: accountsQuery.queryKey })
      client.removeQueries({ queryKey: tradesQuery(id).queryKey })
    },
  })
  const createAccount = () => {
    remove.reset()
    setEditor('create')
  }
  return (
    <main className="mx-auto flex h-[calc(100dvh-49px)] min-h-[400px] w-full max-w-[1680px] flex-col gap-4 px-3 py-4 text-slate-800 sm:px-5 lg:px-7 lg:py-5">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-2 text-xl font-semibold tracking-tight text-slate-950">{title}</h1>
        {account && (
          <>
            <span className="hidden h-5 w-px bg-slate-200 sm:block" />
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <PersonIcon className="hidden text-slate-500 sm:block" />
              <Select.Root
                value={String(account.id)}
                onValueChange={(value) => {
                  setSelected(Number(value))
                  remove.reset()
                }}
              >
                <Select.Trigger
                  aria-label="选择交易账户"
                  className="max-w-[min(60vw,320px)]! cursor-pointer!"
                />
                <Select.Content color="teal" position="popper" className="max-w-[calc(100vw-2rem)]">
                  {accounts.map((item) => (
                    <Select.Item key={item.id} value={String(item.id)}>
                      <span className="block truncate" title={`${item.name} · ${item.account}`}>
                        {item.name} · {item.account}
                      </span>
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
              <span className="text-xs text-slate-500">
                账户资金{' '}
                <strong className="font-medium text-slate-800 tabular-nums">
                  {account.capital == null
                    ? '未设置'
                    : Number(account.capital).toLocaleString('zh-CN', {
                        style: 'currency',
                        currency: 'CNY',
                      })}
                </strong>
              </span>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                  <Button
                    color="gray"
                    variant="ghost"
                    className={`mx-0! ${press}`}
                    disabled={remove.isPending}
                  >
                    <GearIcon />
                    账户管理
                    <ChevronDownIcon />
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content color="teal" align="end" variant="soft">
                  <DropdownMenu.Item onSelect={createAccount}>
                    <PlusIcon />
                    新增账户
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    onSelect={() => {
                      remove.reset()
                      setEditor(account)
                    }}
                  >
                    <Pencil1Icon />
                    编辑当前账户
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator />
                  <DropdownMenu.Item color="red" onSelect={() => setDeleting(account)}>
                    <TrashIcon />
                    删除当前账户
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </div>
          </>
        )}
      </header>
      {remove.error && <ErrorNotice error={remove.error} />}
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={() => void query.refetch()} />
      ) : account ? (
        <Content key={account.id} account={account} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-4 text-center shadow-xs">
          <span className="rounded-2xl bg-teal-50 p-4 text-teal-700">
            <IdCardIcon width={30} height={30} />
          </span>
          <h2 className="text-base font-semibold text-slate-900">添加第一个交易账户</h2>
          <Button color="teal" className={`mt-2! ${press}`} onClick={createAccount}>
            <PlusIcon />
            新增账户
          </Button>
        </div>
      )}
      {editor && (
        <AccountDialog
          account={editor === 'create' ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={async (saved) => {
            await client.invalidateQueries({ queryKey: accountsQuery.queryKey })
            setSelected(saved.id)
            setEditor(null)
          }}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title="删除交易账户"
        description={`确定删除账户「${deleting?.name}」吗？含有交易记录的账户无法删除。`}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
          setDeleting(null)
        }}
      />
    </main>
  )
}
