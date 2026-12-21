// The API sends Shanghai wall time without an offset. Convert offset-aware timestamps first.
const shanghai = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

export function shanghaiTime(value: string) {
  return /(?:Z|[+-]\d\d:?\d\d)$/i.test(value)
    ? shanghai.format(new Date(value))
    : value.replace('T', ' ')
}

export function calcTradeDay(value: string): string {
  const local = shanghaiTime(value)
  const date = new Date(local.slice(0, 10) + 'T00:00:00Z')
  const weekday = date.getUTCDay()
  const night = Number(local.slice(11, 13)) >= 21
  if (weekday === 6) date.setUTCDate(date.getUTCDate() + 2)
  else if (weekday === 0) date.setUTCDate(date.getUTCDate() + 1)
  else if (night) date.setUTCDate(date.getUTCDate() + (weekday === 5 ? 3 : 1))
  return date.toISOString().slice(0, 10)
}

export function shiftMonth(month: string, offset: number) {
  const date = new Date(month + '-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}

// Only weekdays belong to trading weeks. Keep blanks outside the selected month.
export function tradingWeeks(month: string) {
  const date = new Date(month + '-01T00:00:00Z')
  const current = date.getUTCMonth()
  const weeks: (string | null)[][] = []
  while (date.getUTCMonth() === current) {
    const weekday = date.getUTCDay()
    if (weekday >= 1 && weekday <= 5) {
      if (weekday === 1 || !weeks.length) weeks.push(Array(5).fill(null))
      weeks[weeks.length - 1][weekday - 1] = date.toISOString().slice(0, 10)
    }
    date.setUTCDate(date.getUTCDate() + 1)
  }
  return weeks
}
