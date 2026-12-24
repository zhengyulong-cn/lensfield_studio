import type { Time } from 'lightweight-charts'

type Bar = { time: Time }

function seconds(time: Time): number {
  if (typeof time === 'number') return time
  if (typeof time === 'string') return Date.parse(time) / 1000
  return Date.UTC(time.year, time.month - 1, time.day) / 1000
}

export function logicalAtTime(bars: Bar[], time: Time, period: number): number | null {
  const target = seconds(time)
  if (!bars.length || !Number.isFinite(target) || !Number.isFinite(period) || period <= 0)
    return null
  let left = 0
  let right = bars.length
  while (left < right) {
    const middle = Math.floor((left + right) / 2)
    if (seconds(bars[middle].time) < target) left = middle + 1
    else right = middle
  }
  if (left < bars.length && seconds(bars[left].time) === target) return left
  if (left === 0) return null
  const previous = seconds(bars[left - 1].time)
  if (left === bars.length) return left - 1 + (target - previous) / period
  const next = seconds(bars[left].time)
  return left - 1 + (target - previous) / (next - previous)
}

export function timeAtLogical(bars: Bar[], logical: number, period: number): Time | undefined {
  if (
    !bars.length ||
    !Number.isFinite(logical) ||
    logical < 0 ||
    !Number.isFinite(period) ||
    period <= 0
  )
    return undefined
  const lastIndex = bars.length - 1
  if (logical >= lastIndex) {
    if (logical === lastIndex) return bars[lastIndex].time
    return Math.round(seconds(bars[lastIndex].time) + (logical - lastIndex) * period) as Time
  }
  const index = Math.floor(logical)
  const first = seconds(bars[index].time)
  const last = seconds(bars[index + 1].time)
  return Math.round(first + (last - first) * (logical - index)) as Time
}
