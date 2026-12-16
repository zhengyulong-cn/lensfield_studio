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
