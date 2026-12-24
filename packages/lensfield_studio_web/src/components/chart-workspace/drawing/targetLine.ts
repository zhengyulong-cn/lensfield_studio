export const TARGET_RATIOS = [0, 1, 2, 3] as const
export const TARGET_BAND_COLORS = ['#d97706', '#2563eb', '#0891b2'] as const

export function targetPrice(start: number, end: number, ratio: number) {
  return start + (end - start) * ratio
}
