import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Dialog } from '@radix-ui/themes'
import { request } from '../../apis/request'
import { tradePath, tradesQuery } from './api'
import type { Account } from './model'

export default function ExcelImportDialog({
  account,
  onClose,
}: {
  account: Account
  onClose: (created?: number) => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const client = useQueryClient()
  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('请选择 Excel 文件')
      const form = new FormData()
      form.append('file', file)
      return request<{ created: number }>(`${tradePath(account.id)}/import-excel`, {
        method: 'POST',
        body: form,
      })
    },
    onSuccess: async ({ created }) => {
      await client.invalidateQueries({ queryKey: tradesQuery(account.id).queryKey })
      onClose(created)
    },
  })
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !upload.isPending) onClose()
      }}
    >
      <Dialog.Content maxWidth="520px">
        <Dialog.Title>导入 Excel</Dialog.Title>
        <Dialog.Description size="2" color="gray">
          导入到 {account.name} · {account.account}
        </Dialog.Description>
        <div className="mt-4 space-y-3">
          <label className="block text-sm font-medium text-slate-700" htmlFor="trade-excel-file">
            选择 Excel 文件
          </label>
          <input
            id="trade-excel-file"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={upload.isPending}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null)
              upload.reset()
            }}
            className="block w-full text-sm text-slate-600 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-teal-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-teal-700 hover:file:bg-teal-100"
          />
          <p className="text-xs leading-5 text-slate-500">
            支持 .xlsx，按第一行表头识别交易字段。一次最多 10,000 条；截图、标签和记录 ID
            不导入。手续费为空时按 0 处理。
          </p>
          <p className="text-xs leading-5 text-slate-500">
            所需表头：合约代码、手数、方向、开仓价格、开仓时间、平仓价格、平仓时间、手续费、操作盈亏、开仓缘由、平仓缘由、操作反思。未平仓时平仓价格和时间均留空。
          </p>
          {upload.error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {upload.error.message}
            </p>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-3">
          <Button variant="soft" color="gray" disabled={upload.isPending} onClick={() => onClose()}>
            取消
          </Button>
          <Button
            color="teal"
            disabled={!file}
            loading={upload.isPending}
            onClick={() => upload.mutate()}
          >
            确认导入
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  )
}
