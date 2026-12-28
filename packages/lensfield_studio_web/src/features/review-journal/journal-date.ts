export function moveDate(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function isWeekend(day: string) {
  const weekday = new Date(day + 'T00:00:00Z').getUTCDay()
  return weekday === 0 || weekday === 6
}

export function calendarWeekdays(month: string) {
  const first = month + '-01'
  const start = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7
  return Array.from({ length: 30 }, (_, index) =>
    moveDate(first, Math.floor(index / 5) * 7 + (index % 5) - start),
  )
}

export function moveWeekday(day: string, direction: -1 | 1) {
  let next = moveDate(day, direction)
  while (isWeekend(next)) next = moveDate(next, direction)
  return next
}
