const amount = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function money(cents: number | null, signed = false) {
  if (cents === null) return '—'
  if (cents === 0) return '0.00'
  return (signed && cents > 0 ? '+' : '') + amount.format(cents / 100)
}

export function profitColor(value: number | null) {
  if (!value) return 'text-slate-800'
  return value > 0 ? 'text-red-600' : 'text-green-700'
}
