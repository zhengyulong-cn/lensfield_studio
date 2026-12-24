export const FIBONACCI_LEVELS = [0, 0.191, 0.382, 0.5, 0.618, 1] as const
export const FIBONACCI_BANDS = [
  { from: 0, to: 0.382, color: '#d97706' },
  { from: 0.382, to: 0.5, color: '#16a34a' },
  { from: 0.5, to: 0.618, color: '#0891b2' },
  { from: 0.618, to: 1, color: '#dc2626' },
] as const

export function fibonacciPrice(start: number, end: number, ratio: number) {
  return start + (end - start) * ratio
}
