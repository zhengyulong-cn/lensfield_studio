import { usePositionQuote } from './api'
import { floatingProfit, money, type Position } from './model'

export function Profit({ position, price }: { position: Position; price: number | null }) {
  const value = floatingProfit(position, price)
  return (
    <span
      title={value === null ? '缺少报价或合约最小变动单位、每跳金额' : '浮动盈亏（元），未计手续费'}
      className={
        value === null || value === 0
          ? 'text-slate-600'
          : value > 0
            ? 'text-red-600'
            : 'text-emerald-700'
      }
    >
      {value !== null && value > 0 ? '+' : ''}
      {money(value)}
    </span>
  )
}

export function Direction({ position: p }: { position: Pick<Position, 'direction' | 'lots'> }) {
  return (
    <span className={p.direction === 'long' ? 'text-red-600' : 'text-emerald-700'}>
      {p.direction === 'long' ? '多' : '空'} {p.lots} 手
    </span>
  )
}

export default function PositionSummary({
  symbol,
  positions,
}: {
  symbol: string
  positions: Position[]
}) {
  const market = usePositionQuote(symbol)
  if (!positions.length) return null
  return (
    <div
      aria-label="当前持仓"
      className="max-h-24 shrink-0 overflow-auto border-b border-slate-200 bg-slate-50/80 text-xs tabular-nums [scrollbar-width:thin]"
    >
      {positions.map((p) => (
        <div
          key={p.id}
          className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 text-slate-600"
        >
          <strong>
            {p.contract} · <Direction position={p} />
          </strong>
          <span>
            成本 <b className="font-medium text-blue-700">{money(p.cost)}</b>
          </span>
          <span>
            止损 <b className="font-medium text-amber-700">{money(p.stop_price)}</b>
          </span>
          <span>
            浮动盈亏 <Profit position={p} price={market?.price ?? null} />
          </span>
          {market?.status !== '实时' && (
            <span className="text-slate-500">{market?.status ?? '连接中'}</span>
          )}
        </div>
      ))}
    </div>
  )
}
