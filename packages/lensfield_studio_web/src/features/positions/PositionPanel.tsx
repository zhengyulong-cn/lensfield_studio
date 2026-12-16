import { useState, useEffect } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertDialog,
  Badge,
  Button,
  Checkbox,
  Spinner,
  Switch,
  Tabs,
  Tooltip,
} from '@radix-ui/themes'
import { BellIcon, Cross2Icon, PlusIcon, QuestionMarkCircledIcon } from '@radix-ui/react-icons'
import { request, saveJson } from '../../apis/request'
import { IconAction, interactive } from '../../components/chart-workspace/controls'
import { contractKey, type Watchlist } from '../../components/chart-workspace/watchlists'
import { alertsKey, positionsQuery, usePositionQuote } from './api'
import {
  beijingTime,
  conditionLabels,
  isMonitoring,
  localTime,
  money,
  type AlertRecord,
  type Position,
} from './model'
import PositionDialog from './PositionDialog'
import { Direction, Profit } from './PositionSummary'

type Props = {
  lists: Watchlist[]
  symbol: string
  onSelect: (symbol: string) => void
  onClose: () => void
}
type Selection = Pick<Props, 'onSelect' | 'symbol'>
const scroll = 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 [scrollbar-width:thin]'
const empty = 'p-5 text-center text-sm text-slate-500'

function History({ onSelect }: Pick<Props, 'onSelect'>) {
  const query = useInfiniteQuery({
    queryKey: alertsKey,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      request<AlertRecord[]>('/positions/alerts' + (pageParam ? '?before=' + pageParam : ''), {
        signal,
      }),
    getNextPageParam: (last) => (last.length === 50 ? last.at(-1)?.id : undefined),
    refetchInterval: 30000,
  })
  const records = query.data?.pages.flat() ?? []
  return (
    <div className={scroll}>
      {query.isPending ? (
        <Spinner className="mx-auto mt-5" />
      ) : query.error ? (
        <p role="alert" className={empty}>
          {query.error.message}
        </p>
      ) : (
        !records.length && <p className={empty}>暂无触发记录</p>
      )}
      {records.map((record) => (
        <button
          key={record.id}
          className={
            interactive + ' block w-full border-b border-slate-100 py-3 text-left hover:bg-slate-50'
          }
          onClick={() => onSelect(contractKey(record))}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            {record.contract}
            <Badge color={record.direction === 'long' ? 'red' : 'green'}>
              {record.direction === 'long' ? '多单' : '空单'}
            </Badge>
            <time className="ml-auto text-xs font-normal text-slate-500">
              {localTime(record.triggered_at)}
            </time>
          </span>
          <span className="mt-1.5 block text-[13px] leading-5 text-slate-700">{record.reason}</span>
          <span className="mt-1 block text-xs text-slate-500">
            持仓 #{record.position_id} · 触发价 {money(record.price)}
          </span>
        </button>
      ))}
      {query.hasNextPage && (
        <Button
          className="mt-3! w-full!"
          color="gray"
          variant="soft"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          加载更早记录
        </Button>
      )}
    </div>
  )
}

function PositionCard({
  position: p,
  now,
  symbol,
  onSelect,
  onEdit,
}: Selection & { position: Position; now: number; onEdit: () => void }) {
  const client = useQueryClient()
  const key = contractKey(p)
  const selected = key === symbol
  const market = usePositionQuote(key)
  const enabled = isMonitoring(p, now)
  const expired = p.enabled && beijingTime(p.expires_at) <= now
  const change = useMutation({
    mutationFn: (action: 'close' | boolean) =>
      action === 'close'
        ? request('/positions/' + p.id + '/close', { method: 'POST' })
        : saveJson('/positions/' + p.id + '/monitor', 'POST', { enabled: action }),
    onSuccess: () => client.invalidateQueries({ queryKey: positionsQuery.queryKey }),
  })
  return (
    <article
      className={
        'mt-2 rounded-lg border p-3 text-xs tabular-nums ' +
        (selected && !p.closed_at ? 'border-teal-300 bg-teal-50/30' : 'border-slate-200')
      }
    >
      <div className="flex items-center gap-2">
        <button
          className={
            interactive +
            ' flex items-center gap-2 text-sm! font-semibold! text-slate-900 hover:text-teal-700'
          }
          onClick={() => onSelect(key)}
          title="在图表中查看"
        >
          {p.contract}
          <Direction position={p} />
        </button>
        <span className="ml-auto text-slate-500">
          {p.closed_at ? '已平仓' : expired ? '已过期' : enabled ? '监控中' : '未开启'}
        </span>
        {!p.closed_at && (
          <Switch
            aria-label={p.contract + ' 监控开关'}
            disabled={change.isPending}
            size="1"
            checked={enabled}
            color="teal"
            onCheckedChange={change.mutate}
          />
        )}
      </div>
      <p className="mt-1 text-slate-500">
        #{p.id} · 开仓 {localTime(p.open_time)}
      </p>
      <div className="my-2.5 grid grid-cols-3 gap-1 text-slate-500">
        <span>成本价</span>
        <span>止损价</span>
        <span>浮动盈亏</span>
        <b className="font-medium text-slate-900">{money(p.cost)}</b>
        <b className="font-medium text-slate-900">{money(p.stop_price)}</b>
        {p.closed_at ? '—' : <Profit position={p} price={market?.price ?? null} />}
      </div>
      {p.closed_at ? (
        <p className="text-slate-500">平仓 {localTime(p.closed_at)}</p>
      ) : (
        <>
          <div className="space-y-1 border-t border-slate-200/80 pt-2 leading-4 text-slate-500">
            <p>{p.conditions.map((k) => conditionLabels[k]).join(' · ')}</p>
            <p>
              {p.frequency === 'once' ? '仅触发一次' : '反复触发'} ·{' '}
              {[p.popup && '弹窗', p.sound && '声音'].filter(Boolean).join('、')} ·{' '}
              {enabled || expired ? localTime(p.expires_at).slice(5, 16) + ' 到期' : p.days + ' 天'}
            </p>
            {market?.status !== '实时' && (
              <p className="text-amber-700">5F · {market?.status ?? '连接中'}</p>
            )}
            {enabled && p.conditions.includes('candle') && market?.thirtyStatus !== '实时' && (
              <p className="text-amber-700">30F · {market?.thirtyStatus ?? '连接中'}</p>
            )}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <span className="mr-auto text-slate-500">参考价 {money(market?.price ?? null)}</span>
            <Button
              size="1"
              color="gray"
              variant="surface"
              disabled={change.isPending}
              onClick={onEdit}
            >
              编辑
            </Button>
            <AlertDialog.Root>
              <AlertDialog.Trigger>
                <Button size="1" variant="soft" color="red" disabled={change.isPending}>
                  平仓
                </Button>
              </AlertDialog.Trigger>
              <AlertDialog.Content maxWidth="380px">
                <AlertDialog.Title size="4">确认平仓 {p.contract}？</AlertDialog.Title>
                <AlertDialog.Description size="2">
                  将这笔 <Direction position={p} />{' '}
                  持仓标记为已平仓并停止监控。此操作不会向交易所下单。
                </AlertDialog.Description>
                <div className="mt-5 flex justify-end gap-3">
                  <AlertDialog.Cancel>
                    <Button variant="soft" color="gray">
                      取消
                    </Button>
                  </AlertDialog.Cancel>
                  <AlertDialog.Action>
                    <Button color="red" onClick={() => change.mutate('close')}>
                      确认平仓
                    </Button>
                  </AlertDialog.Action>
                </div>
              </AlertDialog.Content>
            </AlertDialog.Root>
          </div>
        </>
      )}
      {change.error && (
        <p role="alert" className="mt-2 text-red-700">
          {change.error.message}
        </p>
      )}
    </article>
  )
}

function Configuration({ lists, symbol, onSelect }: Omit<Props, 'onClose'>) {
  const { data, isPending, error } = useQuery(positionsQuery)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const [openOnly, setOpenOnly] = useState(true)
  const [editing, setEditing] = useState<Position | 'new'>()
  const rows = (data ?? []).filter((p) => !openOnly || !p.closed_at)
  const symbols = [...new Set(lists.flatMap((list) => list.symbols))]
  return (
    <>
      <div className="flex items-center justify-between px-3 pt-3">
        <label className="flex items-center gap-1.5 text-xs">
          <Checkbox
            checked={openOnly}
            color="teal"
            onCheckedChange={(v) => setOpenOnly(v === true)}
          />
          持仓
        </label>
        <Button size="1" color="teal" disabled={!symbols.length} onClick={() => setEditing('new')}>
          <PlusIcon />
          新增持仓
        </Button>
      </div>
      <div className={scroll}>
        {!symbols.length && <p className={empty}>请先将合约加入自选列表</p>}
        {error && (
          <p role="alert" className="py-3 text-sm text-red-700">
            {error.message}
          </p>
        )}
        {isPending ? (
          <Spinner className="mx-auto mt-5" />
        ) : (
          !rows.length &&
          !error &&
          symbols.length > 0 && (
            <p className={empty}>
              {openOnly ? '暂无未平仓记录' : '暂无持仓，点击「新增持仓」开始监控'}
            </p>
          )
        )}
        {rows.map((p) => (
          <PositionCard
            key={p.id}
            position={p}
            now={now}
            symbol={symbol}
            onSelect={onSelect}
            onEdit={() => setEditing(p)}
          />
        ))}
      </div>
      {editing && (
        <PositionDialog
          symbols={symbols}
          symbol={symbol}
          position={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  )
}

export default function PositionPanel({ onClose, ...props }: Props) {
  return (
    <aside
      aria-label="持仓监控"
      className="absolute inset-y-0 right-11 z-10 flex w-[min(22rem,calc(100%-2.75rem))] flex-col border-l border-slate-200 bg-white shadow-lg md:static md:shrink-0 md:shadow-none"
    >
      <header className="flex items-center justify-between px-3 pt-2.5">
        <div className="flex items-center gap-1.5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <BellIcon className="text-teal-700" />
            持仓监控
          </h2>
          <Tooltip content="仅在工作台打开且行情可用时监控。" delayDuration={350}>
            <button
              type="button"
              aria-label="持仓监控运行条件"
              className="inline-flex size-5 cursor-help items-center justify-center rounded text-slate-400 hover:text-teal-700 focus-visible:outline-2 focus-visible:outline-teal-600"
            >
              <QuestionMarkCircledIcon width={14} height={14} />
            </button>
          </Tooltip>
        </div>
        <IconAction label="收起持仓监控" onClick={onClose}>
          <Cross2Icon />
        </IconAction>
      </header>
      <Tabs.Root defaultValue="config" className="flex min-h-0 flex-1 flex-col">
        <Tabs.List color="teal" className="shrink-0">
          <Tabs.Trigger value="config">配置</Tabs.Trigger>
          <Tabs.Trigger value="history">触发记录</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content
          value="config"
          className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
        >
          <Configuration {...props} />
        </Tabs.Content>
        <Tabs.Content
          value="history"
          className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
        >
          <History onSelect={props.onSelect} />
        </Tabs.Content>
      </Tabs.Root>
    </aside>
  )
}
