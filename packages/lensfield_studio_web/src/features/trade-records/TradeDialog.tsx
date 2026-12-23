import { useRef, useState, type ClipboardEvent } from 'react'
import { Checkbox, SegmentedControl, TextArea, TextField } from '@radix-ui/themes'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import FileUpload from '../../components/FileUpload'
import { saveJson } from '../../apis/request'
import {
  clipboardImages,
  maxFiles,
  uploadFiles,
  uploadImages,
  validateImages,
  type ImageItem,
} from '../../apis/uploads'
import { tradesQuery, tradePath } from './api'
import FormDialog, { label } from './FormDialog'
import { tradeFromForm, tradeTags, type Account, type Direction, type Trade } from './model'

type Props = {
  account: Account
  trade?: Trade
  onClose: (saved?: Trade) => void
  lockContract?: boolean
}

function AmountInput({
  name,
  value,
}: {
  name: 'open_price' | 'close_price' | 'fee' | 'profit'
  value?: number | null
}) {
  return (
    <TextField.Root
      name={name}
      type="number"
      inputMode="decimal"
      color="teal"
      required={name === 'open_price'}
      min={name === 'profit' ? undefined : name === 'fee' ? 0 : 0.01}
      step={0.01}
      placeholder={name === 'profit' ? '亏损填负数' : '0.00'}
      defaultValue={value?.toFixed(2) ?? ''}
      onBlur={({ currentTarget: input }) => {
        if (input.value && input.validity.valid) input.value = input.valueAsNumber.toFixed(2)
      }}
    />
  )
}

export default function TradeDialog({ account, trade, onClose, lockContract = false }: Props) {
  const [direction, setDirection] = useState<Direction>(trade?.direction ?? 'long')
  const [images, setImages] = useState<ImageItem[]>(trade?.screenshots ?? [])
  const [tags, setTags] = useState<string[]>(trade?.tags ?? [])
  const [pasting, setPasting] = useState(false)
  const [pasteError, setPasteError] = useState('')
  const pasteLock = useRef(false)
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: async (data: FormData) => {
      const payload = tradeFromForm(data, direction)
      payload.tags = tags
      payload.screenshots = await uploadImages(images, 'trade-records')
      setImages(payload.screenshots)
      const path = tradePath(account.id)
      return saveJson<Trade>(trade ? `${path}/${trade.id}` : path, trade ? 'PUT' : 'POST', payload)
    },
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey: tradesQuery(account.id).queryKey })
      onClose(saved)
    },
  })
  async function paste(event: ClipboardEvent<HTMLFormElement>) {
    const files = clipboardImages(event.clipboardData.items)
    if (!files.length) return
    event.preventDefault()
    if (save.isPending || pasteLock.current) {
      setPasteError('请等待当前操作完成后再粘贴图片')
      return
    }
    const error = validateImages([...images, ...files])
    setPasteError(error)
    if (error) return
    pasteLock.current = true
    setPasting(true)
    try {
      const uploaded = await uploadFiles(files, 'trade-records')
      setImages((previous) => [...previous, ...uploaded])
    } catch (error) {
      setPasteError(error instanceof Error ? error.message : '图片上传失败，请重试')
    } finally {
      pasteLock.current = false
      setPasting(false)
    }
  }
  return (
    <FormDialog
      wide
      title={trade ? `编辑交易记录 #${trade.id}` : '新增交易记录'}
      description={`${account.name} · ${account.account}　时间按北京时间填写`}
      pending={save.isPending}
      submitDisabled={pasting}
      onPaste={(event) => void paste(event)}
      error={save.error}
      onSubmit={save.mutate}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className={`${label} col-span-2`}>
          合约代码
          <TextField.Root
            color="teal"
            name="contract"
            defaultValue={trade?.contract}
            placeholder="例如 jm2705"
            required
            maxLength={95}
            autoComplete="off"
            readOnly={lockContract}
            className={lockContract ? 'bg-slate-50! text-slate-500!' : undefined}
          />
        </label>
        <label className={label}>
          手数
          <TextField.Root
            name="lots"
            inputMode="numeric"
            type="number"
            color="teal"
            defaultValue={trade?.lots ?? 1}
            required
            min={1}
            max={2147483647}
            step={1}
          />
        </label>
        <div className={label}>
          方向
          <SegmentedControl.Root
            size="2"
            aria-label="方向"
            value={direction}
            onValueChange={(value) => setDirection(value as Direction)}
          >
            <SegmentedControl.Item value="long" className="flex-1 cursor-pointer! text-red-700!">
              做多
            </SegmentedControl.Item>
            <SegmentedControl.Item value="short" className="flex-1 cursor-pointer! text-green-700!">
              做空
            </SegmentedControl.Item>
          </SegmentedControl.Root>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(['open', 'close'] as const).map((side) => {
          const open = side === 'open'
          const title = open ? '开仓' : '平仓'
          const price = trade?.[`${side}_price`]
          return (
            <div
              key={side}
              className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3"
            >
              <label className={label}>
                <span>
                  {title}时间
                  {!open && (
                    <span className="ml-2 text-xs font-normal text-slate-500">未平仓可留空</span>
                  )}
                </span>
                <TextField.Root
                  color="teal"
                  type="datetime-local"
                  step={1}
                  name={`${side}_time`}
                  required={open}
                  defaultValue={trade?.[`${side}_time`] ?? ''}
                />
              </label>
              <label className={label}>
                {title}价格
                <AmountInput name={`${side}_price`} value={price} />
              </label>
              <label className={label}>
                {title}缘由
                <TextArea
                  resize="vertical"
                  color="teal"
                  name={`${side}_reason`}
                  rows={2}
                  maxLength={10000}
                  defaultValue={trade?.[`${side}_reason`]}
                  placeholder={open ? '记录入场依据' : '记录离场依据'}
                />
              </label>
            </div>
          )
        })}
      </div>
      <fieldset className="grid min-w-0 grid-cols-2 items-center gap-3 sm:grid-cols-[auto_1fr_1fr]">
        <legend className="sr-only">交易结果</legend>
        <span
          aria-hidden
          className="col-span-2 text-sm font-semibold text-slate-800 sm:col-span-1 sm:mr-2"
        >
          交易结果
        </span>
        <label className={`${label} sm:grid sm:grid-cols-[auto_1fr] sm:items-center`}>
          手续费
          <AmountInput name="fee" value={trade?.fee} />
        </label>
        <label className={`${label} sm:grid sm:grid-cols-[auto_1fr] sm:items-center`}>
          操作盈亏
          <AmountInput name="profit" value={trade?.profit} />
        </label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-slate-800">标签</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {[...new Set([...tradeTags, ...tags])].map((tag) => (
            <label
              key={tag}
              className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700"
            >
              <Checkbox
                color="teal"
                checked={tags.includes(tag)}
                onCheckedChange={(checked) =>
                  setTags((current) =>
                    checked === true ? [...current, tag] : current.filter((item) => item !== tag),
                  )
                }
              />
              {tag}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label}>
        操作反思
        <TextArea
          name="reflection"
          color="teal"
          rows={2}
          resize="vertical"
          maxLength={10000}
          defaultValue={trade?.reflection}
          placeholder="执行情况、值得保留或改进的地方"
        />
      </label>
      <div className={label}>
        <div className="flex items-center gap-2">
          开平仓截图
          <span className="text-xs font-normal text-slate-500 tabular-nums">
            {images.length}/{maxFiles}
          </span>
        </div>
        <FileUpload
          value={images}
          onChange={(items) => {
            setPasteError('')
            setImages(items)
          }}
          disabled={save.isPending}
          uploading={pasting}
        />
        {pasteError && (
          <span role="alert" className="text-xs font-normal text-red-700">
            {pasteError}
          </span>
        )}
      </div>
    </FormDialog>
  )
}
