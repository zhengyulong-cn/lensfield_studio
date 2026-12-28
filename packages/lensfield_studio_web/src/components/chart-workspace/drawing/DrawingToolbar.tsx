import { useState, type ComponentProps, type ComponentType } from 'react'
import { Button, Dialog, IconButton, Tooltip } from '@radix-ui/themes'
import {
  ArrowTopRightIcon,
  ClipboardCopyIcon,
  Cross2Icon,
  CursorArrowIcon,
  DownloadIcon,
  MinusIcon,
  RulerHorizontalIcon,
  SquareIcon,
  TrashIcon,
  ThickArrowUpIcon,
  ThickArrowDownIcon,
  FontRomanIcon,
} from '@radix-ui/react-icons'
import ConfirmDialog from '../../ConfirmDialog'
import PolylineIcon from '../../icons/PolylineIcon'
import FibonacciIcon from '../../icons/FibonacciIcon'
import TargetLineIcon from '../../icons/TargetLineIcon'
import CrossPeriodIcon from '../../icons/CrossPeriodIcon'
import { LongProfitLineIcon, ShortProfitLineIcon } from '../../icons/ProfitLineIcons'
import { contractLabel } from '../watchlists'
import { useDrawings } from './context'
import type { TwoPointDrawingTool } from './strategies/types'

const groups: {
  label: string
  tools: {
    id: TwoPointDrawingTool
    label: string
    icon: ComponentType<ComponentProps<typeof MinusIcon>>
  }[]
}[] = [
  {
    label: '线条和标记',
    tools: [
      { id: 'segment', label: '线段', icon: MinusIcon },
      { id: 'polyline', label: '折线', icon: PolylineIcon },
      { id: 'arrow_segment', label: '箭头线段', icon: ArrowTopRightIcon },
      { id: 'arrow_up', label: '向上箭头', icon: ThickArrowUpIcon },
      { id: 'arrow_down', label: '向下箭头', icon: ThickArrowDownIcon },
      { id: 'text', label: '文本', icon: FontRomanIcon },
    ],
  },
  {
    label: '区域和测量',
    tools: [
      { id: 'rectangle', label: '矩形', icon: SquareIcon },
      { id: 'measure', label: '测量', icon: RulerHorizontalIcon },
      { id: 'long_position', label: '多头盈亏线', icon: LongProfitLineIcon },
      { id: 'short_position', label: '空头盈亏线', icon: ShortProfitLineIcon },
      { id: 'target_line', label: '度量目标线', icon: TargetLineIcon },
      { id: 'fibonacci', label: '黄金分割线', icon: FibonacciIcon },
    ],
  },
]

function RailButton({
  label,
  icon: Icon,
  pressed,
  disabled,
  onClick,
}: {
  label: string
  icon: ComponentType<ComponentProps<typeof MinusIcon>>
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <Tooltip side="right" content={label}>
      <IconButton
        aria-label={label}
        aria-pressed={pressed}
        disabled={disabled}
        variant="soft"
        color="gray"
        className={`size-7! shrink-0! rounded-md! shadow-none! enabled:cursor-pointer disabled:cursor-not-allowed disabled:opacity-35! focus-visible:-outline-offset-2! focus-visible:outline-teal-500! ${
          pressed
            ? 'bg-teal-700! text-white! enabled:hover:bg-teal-800!'
            : 'bg-transparent! text-slate-600! enabled:hover:bg-slate-100! enabled:hover:text-slate-900!'
        }`}
        onClick={onClick}
      >
        <Icon
          width={18}
          height={18}
          className={Icon === MinusIcon || Icon === RulerHorizontalIcon ? '-rotate-45' : undefined}
        />
      </IconButton>
    </Tooltip>
  )
}

export default function DrawingToolbar({
  symbol,
  disabled,
}: {
  symbol: string
  disabled: boolean
}) {
  const state = useDrawings()
  const [exportOpen, setExportOpen] = useState(false)
  const [copyStatus, setCopyStatus] = useState('')
  const [deleteSymbol, setDeleteSymbol] = useState<string | null>(null)
  const selected = state.drawings.find(
    (item) => item.id === state.selected && item.symbol === symbol,
  )
  const crossPeriod = selected?.crossPeriod ?? state.crossPeriod
  const items = state.drawings.filter((item) => item.symbol === symbol)
  const json = JSON.stringify({ version: 1, drawings: items }, null, 2)
  function download() {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'drawings.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <aside
      aria-label="绘图工具"
      className="z-10 flex w-8 shrink-0 flex-col items-center gap-1 overflow-x-hidden overflow-y-auto border-r border-slate-200 bg-white py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <RailButton
        label="选择和移动"
        icon={CursorArrowIcon}
        pressed={state.tool === null}
        onClick={() => state.setTool(null)}
      />
      {groups.map((group) => (
        <div
          key={group.label}
          role="group"
          aria-label={group.label}
          className="flex shrink-0 flex-col items-center gap-1"
        >
          <div aria-hidden="true" className="my-0.5 h-px w-5 bg-slate-200" />
          {group.tools.map(({ id, label, icon: Icon }) => (
            <RailButton
              key={id}
              label={label}
              icon={Icon}
              pressed={state.tool === id}
              disabled={disabled || !symbol}
              onClick={() => {
                state.setSelected(null)
                state.setTool(state.tool === id ? null : id)
              }}
            />
          ))}
        </div>
      ))}
      <div aria-hidden="true" className="my-0.5 h-px w-5 shrink-0 bg-slate-200" />
      <RailButton
        label="跨周期显示"
        icon={CrossPeriodIcon}
        pressed={crossPeriod}
        onClick={() =>
          selected
            ? state.update(selected.id, { crossPeriod: !crossPeriod })
            : state.setCrossPeriod(!crossPeriod)
        }
      />
      <RailButton
        label="导出当前合约绘图 JSON"
        icon={DownloadIcon}
        disabled={!items.length}
        onClick={() => {
          setCopyStatus('')
          setExportOpen(true)
        }}
      />
      <div aria-hidden="true" className="my-0.5 h-px w-5 shrink-0 bg-slate-200" />
      <RailButton
        label="删除当前合约所有绘图"
        icon={TrashIcon}
        disabled={!items.length}
        onClick={() => setDeleteSymbol(symbol)}
      />
      <ConfirmDialog
        open={deleteSymbol !== null}
        title="删除合约所有绘图"
        description={`确定删除 ${deleteSymbol ? contractLabel(deleteSymbol) : ''} 的全部 ${state.drawings.filter((item) => item.symbol === deleteSymbol).length} 个绘图吗？所有周期和跨周期的绘图都会被删除，此操作无法撤销。`}
        onClose={() => setDeleteSymbol(null)}
        onConfirm={() => {
          if (deleteSymbol) state.removeBySymbol(deleteSymbol)
          setDeleteSymbol(null)
        }}
      />
      <Dialog.Root open={exportOpen} onOpenChange={setExportOpen}>
        <Dialog.Content maxWidth="650px">
          <Dialog.Title>导出绘图 JSON</Dialog.Title>
          <Dialog.Description size="2" color="gray">
            当前合约共 {items.length} 个图形，包含周期和跨周期设置。
          </Dialog.Description>
          <pre
            tabIndex={0}
            className="mt-4 max-h-[50dvh] overflow-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-700"
          >
            {json}
          </pre>
          {copyStatus && (
            <p role="status" className="mt-2 text-xs text-slate-500">
              {copyStatus}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Dialog.Close>
              <Button color="gray" variant="soft">
                <Cross2Icon />
                关闭
              </Button>
            </Dialog.Close>
            <Button
              color="gray"
              variant="soft"
              onClick={() => {
                if (!navigator.clipboard) {
                  setCopyStatus('当前环境无法访问剪贴板，可以下载 JSON。')
                  return
                }
                void navigator.clipboard.writeText(json).then(
                  () => setCopyStatus('已复制到剪贴板。'),
                  () => setCopyStatus('复制失败，可以下载 JSON。'),
                )
              }}
            >
              <ClipboardCopyIcon />
              复制
            </Button>
            <Button color="teal" onClick={download}>
              <DownloadIcon />
              下载 JSON
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Root>
    </aside>
  )
}
