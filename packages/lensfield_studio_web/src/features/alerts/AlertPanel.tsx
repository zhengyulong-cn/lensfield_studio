import { useEffect, useState } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, Checkbox, Spinner, Switch, Tabs } from '@radix-ui/themes'
import {
  BellIcon,
  Cross2Icon,
  Pencil1Icon,
  PlusIcon,
  SpeakerLoudIcon,
  TrashIcon,
} from '@radix-ui/react-icons'
import { request } from '../../apis/request'
import ConfirmDialog from '../../components/ConfirmDialog'
import { IconAction, interactive } from '../../components/chart-workspace/controls'
import { contractKey } from '../../components/chart-workspace/watchlists'
import {
  conditions,
  frequencies,
  logsKey,
  periods,
  rulesKey,
  source,
  stamp,
  type AlertLog,
  type Rule,
} from './model'
import { playAlert, unlockAudio } from './sound'
import RuleForm from './RuleForm'
import { isExpired, rulesQuery } from './rules'
import { calcTradeDay } from '../trade-records/analysis/trade-day'

type Props = {
  symbol: string
  latestPrice: number | null
  symbols: string[]
  onSelect: (value: string) => void
  onClose: () => void
}
const card = 'rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-xs'
const empty = 'py-10 text-center text-sm text-slate-500'
const scroll =
  'min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-slate-50/70 p-3 [scrollbar-width:thin]'

function Rules({
  position,
  symbol,
  latestPrice,
  symbols,
  onSelect,
}: Omit<Props, 'onClose'> & { position: boolean }) {
  const client = useQueryClient()
  const [editor, setEditor] = useState<Rule | 'new'>()
  const [deleting, setDeleting] = useState<Rule>()
  const query = useQuery(rulesQuery)
  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
      request<void>('/alerts/' + id + '/enabled', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      }),
    onSettled: () => client.invalidateQueries({ queryKey: rulesKey }),
  })
  const remove = useMutation({
    mutationFn: (id: number) => request('/alerts/' + id, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: rulesKey }),
  })
  const rows = query.data?.filter((rule) => (rule.kind === 'position') === position)
  const now = query.dataUpdatedAt
  const busy = !!editor || remove.isPending || toggle.isPending
  return (
    <>
      <div className="flex shrink-0 items-center justify-between px-3 py-2">
        <span className="text-xs text-slate-500">全部合约 · {rows?.length ?? 0} 条</span>
        <Button
          color="teal"
          size="1"
          disabled={busy || !symbols.length}
          onClick={() => setEditor('new')}
        >
          <PlusIcon />
          新增{position ? '持仓' : '监控'}
        </Button>
      </div>
      <div className={scroll} key={editor ? 'form' : 'list'}>
        {editor && (
          <RuleForm
            rule={editor === 'new' ? undefined : editor}
            position={position}
            symbol={symbol}
            latestPrice={latestPrice}
            symbols={symbols}
            onClose={() => setEditor(undefined)}
          />
        )}
        {query.isPending && <Spinner />}
        {(query.error || remove.error) && (
          <p role="alert" className="text-sm text-red-600">
            {(query.error || remove.error)?.message}
          </p>
        )}
        {!editor && rows?.length === 0 && (
          <p className={empty}>
            {symbols.length ? '暂无' + (position ? '持仓' : '基础') + '监控' : '请先选择合约'}
          </p>
        )}
        {rows?.map((rule) => {
          if (editor && editor !== 'new' && editor.id === rule.id) return null
          const expired = isExpired(rule, now)
          const ended = rule.triggered || expired
          const switching = toggle.isPending && toggle.variables.id === rule.id
          const state = rule.triggered
            ? '已触发'
            : expired
              ? '已过期'
              : !rule.enabled
                ? '已暂停'
                : rule.realtime
                  ? '监控中'
                  : '采集关闭'
          const long = rule.config.direction === 'long'
          return (
            <article key={rule.id} className={card}>
              <header className="flex items-center gap-1.5">
                <button
                  className={
                    interactive +
                    ' truncate text-sm! font-semibold! text-slate-900 hover:text-teal-700'
                  }
                  onClick={() => onSelect(contractKey(rule))}
                >
                  {rule.exchange}.{rule.contract}
                </button>
                <Badge
                  color={state === '监控中' ? 'teal' : state === '采集关闭' ? 'amber' : 'gray'}
                >
                  {state}
                </Badge>
                <span className="mr-auto text-xs text-slate-400">#{rule.id}</span>
                <Switch
                  size="1"
                  color="teal"
                  aria-label={rule.contract + ' 监控开关 #' + rule.id}
                  aria-busy={switching}
                  className="shrink-0 enabled:cursor-pointer!"
                  checked={!ended && (switching ? toggle.variables.enabled : rule.enabled)}
                  disabled={ended || busy}
                  onCheckedChange={(enabled) => toggle.mutate({ id: rule.id, enabled })}
                />
                <IconAction label="编辑监控" disabled={busy} onClick={() => setEditor(rule)}>
                  <Pencil1Icon />
                </IconAction>
                <IconAction
                  danger
                  label="删除监控"
                  disabled={busy}
                  onClick={() => setDeleting(rule)}
                >
                  <TrashIcon />
                </IconAction>
              </header>
              {toggle.error && toggle.variables.id === rule.id && (
                <p role="alert" className="text-xs text-red-600">
                  {toggle.error.message}
                </p>
              )}
              {rule.kind === 'position' ? (
                <>
                  <div className="mt-1 flex items-center gap-2 text-sm tabular-nums">
                    <Badge color={long ? 'red' : 'green'}>{long ? '多头' : '空头'}</Badge> 成本{' '}
                    {rule.config.cost} · 止损 {rule.config.stop_price}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    {long ? '下穿' : '上穿'}止损价 · 5F、30F{' '}
                    {long ? '阴包阳 / 滞涨' : '阳包阴 / 滞跌'}
                  </p>
                </>
              ) : (
                <p className="my-1 text-sm text-slate-800">
                  {rule.config.period && periods[rule.config.period]} {conditions[rule.kind]}{' '}
                  {rule.config.price}
                  {rule.config.lower_price &&
                    ` ${rule.config.lower_price} ～ ${rule.config.upper_price}`}
                </p>
              )}
              <div className="mt-2 flex flex-wrap justify-between gap-1 border-t border-slate-100 pt-2 text-xs text-slate-500">
                <span>{frequencies[rule.frequency]}</span>
                <span className="tabular-nums" title={stamp(rule.expires_at)}>
                  至 {stamp(rule.expires_at).slice(5, 16)}
                </span>
              </div>
            </article>
          )
        })}
      </div>
      <ConfirmDialog
        open={!!deleting}
        title="删除监控"
        description={
          '删除 ' + deleting?.contract + ' 的监控 #' + deleting?.id + '？已触发的日志会保留。'
        }
        onClose={() => setDeleting(undefined)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
          setDeleting(undefined)
        }}
      />
    </>
  )
}

function History({ onSelect }: Pick<Props, 'onSelect'>) {
  const [currentDayOnly, setCurrentDayOnly] = useState(true)
  const [tradeDay, setTradeDay] = useState(() => calcTradeDay(new Date().toISOString()))
  useEffect(() => {
    const timer = window.setInterval(
      () => setTradeDay(calcTradeDay(new Date().toISOString())),
      60_000,
    )
    return () => window.clearInterval(timer)
  }, [])
  const logs = useInfiniteQuery({
    queryKey: [...logsKey, currentDayOnly ? tradeDay : 'all'],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams()
      if (pageParam) params.set('before', String(pageParam))
      if (currentDayOnly) params.set('trade_day', tradeDay)
      const query = params.toString()
      return request<AlertLog[]>('/alerts/logs' + (query ? '?' + query : ''), { signal })
    },
    getNextPageParam: (page) => (page.length === 50 ? page.at(-1)?.id : undefined),
  })
  return (
    <div className={scroll}>
      <label className="flex w-fit cursor-pointer items-center gap-2 px-1 py-1 text-xs text-slate-600">
        <Checkbox
          color="teal"
          checked={currentDayOnly}
          onCheckedChange={(checked) => setCurrentDayOnly(checked === true)}
        />
        当前交易日
        {currentDayOnly && <span className="tabular-nums text-slate-400">{tradeDay}</span>}
      </label>
      {logs.isPending && <Spinner />}
      {logs.error && (
        <p role="alert" className="text-sm text-red-600">
          {logs.error.message}
        </p>
      )}
      {logs.data?.pages[0]?.length === 0 && (
        <p className={empty}>{currentDayOnly ? '当前交易日暂无触发日志' : '暂无触发日志'}</p>
      )}
      {logs.data?.pages.flat().map((log) => (
        <article key={log.id} className={card}>
          <header className="flex items-center gap-2">
            <button
              className={
                interactive + ' truncate text-sm! font-semibold! text-slate-900 hover:text-teal-700'
              }
              onClick={() => onSelect(contractKey(log))}
            >
              {log.exchange}.{log.contract}
            </button>
            <Badge color={log.kind === 'position' ? 'blue' : 'teal'}>{source(log.kind)}</Badge>
            <span className="ml-auto text-xs text-slate-400">#{log.rule_id}</span>
          </header>
          <p className="my-2 text-sm">{log.reason}</p>
          <div className="flex flex-wrap justify-between text-xs text-slate-500 tabular-nums">
            <span>触发价 {log.price}</span>
            <time>{stamp(log.time)}</time>
          </div>
        </article>
      ))}
      {logs.hasNextPage && (
        <Button
          color="gray"
          variant="soft"
          className="w-full!"
          loading={logs.isFetchingNextPage}
          onClick={() => void logs.fetchNextPage()}
        >
          加载更早记录
        </Button>
      )}
    </div>
  )
}

export default function AlertPanel({ onClose, ...props }: Props) {
  return (
    <aside
      aria-label="预警监控"
      className="absolute inset-y-0 right-11 z-10 flex w-[min(22rem,calc(100%-2.75rem))] flex-col border-l border-slate-200 bg-white shadow-lg md:static md:shrink-0 md:shadow-none"
    >
      <header className="flex items-center gap-2 px-3 pt-2">
        <BellIcon className="text-teal-700" />
        <h2 className="mr-auto text-sm font-semibold text-slate-900">预警监控</h2>
        <IconAction
          label="试听预警声音"
          onClick={() => {
            unlockAudio()
            playAlert()
          }}
        >
          <SpeakerLoudIcon />
        </IconAction>
        <IconAction label="收起预警监控" onClick={onClose}>
          <Cross2Icon />
        </IconAction>
      </header>
      <Tabs.Root defaultValue="basic" className="flex min-h-0 flex-1 flex-col">
        <Tabs.List color="teal" size="2" justify="center">
          <Tabs.Trigger value="basic">基础监控</Tabs.Trigger>
          <Tabs.Trigger value="position">持仓监控</Tabs.Trigger>
          <Tabs.Trigger value="logs">日志</Tabs.Trigger>
        </Tabs.List>
        {['basic', 'position', 'logs'].map((tab) => (
          <Tabs.Content
            key={tab}
            value={tab}
            className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden!"
          >
            {tab === 'logs' ? (
              <History onSelect={props.onSelect} />
            ) : (
              <Rules {...props} position={tab === 'position'} />
            )}
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </aside>
  )
}
