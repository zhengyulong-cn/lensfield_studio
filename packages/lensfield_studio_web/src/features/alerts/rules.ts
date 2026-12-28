import { queryOptions } from '@tanstack/react-query'
import { request } from '../../apis/request'
import { contractKey } from '../../components/chart-workspace/watchlists'
import { rulesKey, type Rule } from './model'

export const rulesQuery = queryOptions({
  queryKey: rulesKey,
  queryFn: ({ signal }) => request<Rule[]>('/alerts', { signal }),
  staleTime: 30000,
})

export function isExpired(rule: Rule, now: number) {
  return Date.parse(rule.expires_at + '+08:00') <= now
}

export function positionLines(rules: Rule[], symbol: string, now: number) {
  const positions = rules.filter(
    (rule) =>
      rule.kind === 'position' &&
      contractKey(rule) === symbol &&
      !rule.triggered &&
      !isExpired(rule, now),
  )
  return positions.flatMap((rule) => {
    if (!rule.config.cost || !rule.config.stop_price) return []
    const prefix = positions.length > 1 ? '#' + rule.id + ' ' : ''
    return [
      { title: prefix + '成本', price: Number(rule.config.cost), color: '#2563eb', dashed: false },
      {
        title: prefix + '止损',
        price: Number(rule.config.stop_price),
        color: '#c2410c',
        dashed: true,
      },
    ]
  })
}

export function alertPriceLines(rules: Rule[], symbol: string, now: number) {
  const active = rules.filter(
    (rule) =>
      contractKey(rule) === symbol &&
      (rule.kind === 'price_up' || rule.kind === 'price_down' || rule.kind === 'price_cross') &&
      !rule.triggered &&
      !isExpired(rule, now) &&
      Number.isFinite(Number(rule.config.price)),
  )
  return active.map((rule) => ({
    id: rule.id,
    title: `预警线：${Number(rule.config.price).toFixed(2)}`,
    price: Number(rule.config.price),
    color:
      rule.kind === 'price_up' ? '#dc2626' : rule.kind === 'price_down' ? '#16a34a' : '#d97706',
    dashed: true,
  }))
}
