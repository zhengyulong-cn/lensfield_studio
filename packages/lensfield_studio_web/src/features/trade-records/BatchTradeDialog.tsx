import { useMemo, useState } from 'react'
import { Button, Dialog, IconButton, TextArea } from '@radix-ui/themes'
import { CheckIcon, CopyIcon, Cross2Icon } from '@radix-ui/react-icons'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { saveJson } from '../../apis/request'
import { tradePath, tradesQuery } from './api'
import { importPrompt, parseTradeImport } from './batch-import'
import { displayNumber, displayTime, type Account } from './model'

export default function BatchTradeDialog({
  account,
  onClose,
}: {
  account: Account
  onClose: (created?: number) => void
}) {
  const [text, setText] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const parsed = useMemo(() => parseTradeImport(text), [text])
  const invalid = parsed.rows.filter((row) => row.error).length
  const missingFees = parsed.rows.filter((row) => row.missingFee).length
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: () =>
      saveJson<{ created: number }>(`${tradePath(account.id)}/batch`, 'POST', {
        records: parsed.rows.map((row) => row.trade),
      }),
    onSuccess: ({ created }) => {
      void client.invalidateQueries({ queryKey: tradesQuery(account.id).queryKey })
      onClose(created)
    },
  })

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(importPrompt)
      setCopyStatus('已复制')
    } catch {
      setCopyStatus('复制失败，请检查剪贴板权限')
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose()
      }}
    >
      <Dialog.Content
        maxWidth="1320px"
        className="flex h-[85dvh] max-h-[90dvh] flex-col overflow-hidden! p-0!"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <Dialog.Title size="4" mb="1">
              批量新增记录
            </Dialog.Title>
            <Dialog.Description size="2" color="gray">
              导入到 {account.name} · 粘贴 JSON 后核对识别结果
            </Dialog.Description>
          </div>
          <Dialog.Close>
            <IconButton aria-label="关闭" variant="ghost" color="gray" disabled={save.isPending}>
              <Cross2Icon />
            </IconButton>
          </Dialog.Close>
        </header>
        <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:overflow-hidden">
          <div className="flex min-h-72 flex-col gap-3 border-b border-slate-200 p-4 md:min-h-0 md:border-r md:border-b-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="trade-import-json" className="text-sm font-semibold text-slate-800">
                记录 JSON
              </label>
              <Button size="1" variant="soft" color="teal" onClick={() => void copyPrompt()}>
                {copyStatus === '已复制' ? <CheckIcon /> : <CopyIcon />} 复制识别提示词
              </Button>
            </div>
            <p className="text-xs leading-5 text-slate-500">
              将提示词和成交截图发给 ChatGPT，再将生成的 JSON 数组粘贴到这里。
            </p>
            <TextArea
              id="trade-import-json"
              color="teal"
              resize="none"
              value={text}
              onChange={(event) => setText(event.target.value)}
              disabled={save.isPending}
              placeholder="在此粘贴 JSON 数组…"
              className="min-h-48 flex-1 font-mono! text-xs!"
            />
            <span role="status" className="min-h-4 text-xs text-teal-700">
              {copyStatus}
            </span>
          </div>
          <div className="flex min-h-80 min-w-0 flex-col p-4 md:min-h-0">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800">识别预览</h3>
              <span className="text-xs text-slate-500">
                {parsed.rows.length
                  ? `共 ${parsed.rows.length} 条${invalid ? `，${invalid} 条待修正` : ''}`
                  : '等待粘贴'}
              </span>
            </div>
            {parsed.error && (
              <p role="alert" className="mb-3 rounded-md bg-red-50 p-2 text-xs text-red-700">
                {parsed.error}
              </p>
            )}
            {missingFees > 0 && (
              <p className="mb-3 rounded-md bg-amber-50 p-2 text-xs leading-5 text-amber-800">
                {missingFees} 条记录未识别到手续费，导入时按 0 保存，请核对后补充。
              </p>
            )}
            <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[960px] text-left text-xs whitespace-nowrap tabular-nums">
                <thead className="sticky top-0 bg-slate-50 text-slate-500 [&_th]:px-3 [&_th]:py-2.5 [&_th]:font-medium">
                  <tr>
                    <th>序号</th>
                    <th>合约</th>
                    <th>方向 / 手数</th>
                    <th>开仓时间 / 价格</th>
                    <th>平仓时间 / 价格</th>
                    <th>手续费</th>
                    <th>操作盈亏</th>
                    <th>备注</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700 [&_td]:px-3 [&_td]:py-3">
                  {parsed.rows.map(({ index, trade, error, missingFee }) =>
                    trade ? (
                      <tr key={index}>
                        <td>{index}</td>
                        <td className="font-semibold">{trade.contract}</td>
                        <td>
                          {trade.direction === 'long' ? '做多' : '做空'} · {trade.lots} 手
                        </td>
                        <td>
                          {displayTime(trade.open_time)}
                          <br />
                          {displayNumber(trade.open_price)}
                        </td>
                        <td>
                          {trade.close_time ? (
                            <>
                              {displayTime(trade.close_time)}
                              <br />
                              {displayNumber(trade.close_price)}
                            </>
                          ) : (
                            '未平仓'
                          )}
                        </td>
                        <td>{missingFee ? 0 : displayNumber(trade.fee)}</td>
                        <td>{displayNumber(trade.profit)}</td>
                        <td
                          className="max-w-56 truncate"
                          title={[trade.open_reason, trade.close_reason, trade.reflection]
                            .filter(Boolean)
                            .join(' / ')}
                        >
                          {[trade.open_reason, trade.close_reason, trade.reflection]
                            .filter(Boolean)
                            .join(' / ') || '—'}
                        </td>
                      </tr>
                    ) : (
                      <tr key={index}>
                        <td>{index}</td>
                        <td colSpan={7} className="text-red-700">
                          {error}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
              {!parsed.rows.length && !parsed.error && (
                <p className="px-4 py-12 text-center text-sm text-slate-400">
                  粘贴后将在这里显示记录
                </p>
              )}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              请核对合约、开平仓配对及金额。截图可在导入后编辑记录时添加。
            </p>
          </div>
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 px-5 py-3">
          {save.error && (
            <p role="alert" className="mr-auto text-sm text-red-700">
              {save.error.message}。请刷新记录确认后再重试。
            </p>
          )}
          <Button variant="soft" color="gray" disabled={save.isPending} onClick={() => onClose()}>
            取消
          </Button>
          <Button
            color="teal"
            loading={save.isPending}
            disabled={!parsed.rows.length || !!invalid || !!parsed.error}
            onClick={() => save.mutate()}
          >
            确认新增 {parsed.rows.length || ''} 条
          </Button>
        </footer>
      </Dialog.Content>
    </Dialog.Root>
  )
}
