export type Fill = { index: number; price: number }
export type TradeReview = {
  id: number
  direction: 'long' | 'short'
  open: Fill | null
  close: Fill | null
  closed: boolean
}

/** Inclusive logical indexes. Shift the window at history boundaries instead of losing bars. */
export function reviewRange(total: number, { open, close }: TradeReview) {
  const start = open?.index ?? close?.index
  if (start === undefined || !total) return null
  const end = close?.index ?? start
  const span = end - start + 1
  const count = Math.min(total, span > 150 ? span + 2 * Math.ceil(span * 0.04) : 150)
  const from = Math.max(0, Math.min(total - count, start - Math.floor((count - span) / 2)))
  return { from, to: from + count - 1 }
}

export function reviewWarning(review: TradeReview) {
  if (!review.open && review.closed && !review.close) return '缺少开平仓时段的 K 线'
  if (!review.open) return '缺少开仓时段的 K 线'
  if (review.closed && !review.close) return '缺少平仓时段的 K 线'
  return null
}
