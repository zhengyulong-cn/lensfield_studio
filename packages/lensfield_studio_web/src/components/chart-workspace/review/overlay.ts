import type {
  IChartApi,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  Time,
} from 'lightweight-charts'
import { reviewRange, type Fill, type TradeReview } from './review'

type Point = { x: number; y: number }

function drawFill(
  ctx: CanvasRenderingContext2D,
  point: Point,
  text: string,
  color: string,
  side: 'left' | 'right',
  gap: number,
  width: number,
  height: number,
) {
  const { x, y } = point
  if (x < -4 || x > width + 4 || y < 0 || y > height) return
  ctx.font = '600 11px system-ui, sans-serif'
  const w = Math.ceil(ctx.measureText(text).width) + 12
  const left = Math.max(1, Math.min(width - w - 1, side === 'left' ? x - gap - w : x + gap))
  const top = Math.max(1, Math.min(height - 21, y - 10))
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(side === 'left' ? left + w : left, top + 10)
  ctx.stroke()
  ctx.beginPath()
  ctx.roundRect(left, top, w, 20, 4)
  ctx.fill()
  ctx.fillStyle = 'white'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, left + w / 2, top + 10)
  ctx.beginPath()
  ctx.arc(x, y, 4.5, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.strokeStyle = 'white'
  ctx.stroke()
}

export function focusTradeReview(
  chart: IChartApi,
  series: ISeriesApi<'Candlestick'>,
  review: TradeReview,
  total: number,
) {
  const range = reviewRange(total, review)
  if (!range) return
  series.applyOptions({ priceLineVisible: false, lastValueVisible: false })
  chart.timeScale().applyOptions({ minBarSpacing: 0.001, lockVisibleTimeRangeOnResize: true })
  series.priceScale().setAutoScale(true)
  chart.timeScale().setVisibleLogicalRange(range)
}

export function attachTradeReviews(
  chart: IChartApi,
  series: ISeriesApi<'Candlestick'>,
  selected: TradeReview,
  others: TradeReview[],
) {
  const reviews = [...others, selected]
  const scale = chart.timeScale()
  const position = (fill: Fill | null): Point | null => {
    if (!fill) return null
    const x = scale.logicalToCoordinate(fill.index as Logical)
    const y = series.priceToCoordinate(fill.price)
    return x === null || y === null ? null : { x, y }
  }
  let dimmed = false
  const view: IPrimitivePaneView = {
    zOrder: () => 'top',
    renderer: () => ({
      draw: (target) =>
        target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
          for (const review of reviews) {
            const { open, close } = review
            const a = position(open)
            const b = position(close)
            const { width, height } = mediaSize
            ctx.save()
            if (a && b) {
              ctx.save()
              ctx.setLineDash([6, 4])
              ctx.lineWidth = 2
              ctx.strokeStyle = '#000'
              ctx.globalAlpha = review.id === selected.id && dimmed ? 0.2 : 1
              ctx.beginPath()
              ctx.moveTo(a.x, a.y)
              // At nearly identical pixels the point markers would cover a straight line.
              if (Math.hypot(a.x - b.x, a.y - b.y) < 12) {
                const side = a.x > width / 2 ? -26 : 26
                ctx.bezierCurveTo(a.x + side, a.y - 16, b.x + side, b.y + 16, b.x, b.y)
              } else ctx.lineTo(b.x, b.y)
              ctx.stroke()
              ctx.restore()
            }
            const long = review.direction === 'long'
            const gap = Math.max(8, scale.options().barSpacing / 2 + 5)
            if (open && a)
              drawFill(
                ctx,
                a,
                `开${long ? '多' : '空'} ${open.price.toFixed(2)}`,
                long ? '#b91c1c' : '#047857',
                'left',
                gap,
                width,
                height,
              )
            if (close && b)
              drawFill(
                ctx,
                b,
                `平仓 ${close.price.toFixed(2)}`,
                '#1e293b',
                'right',
                gap,
                width,
                height,
              )
            ctx.restore()
          }
        }),
    }),
  }
  let timer: number | undefined
  const primitive: ISeriesPrimitive<Time> = {
    paneViews: () => [view],
    autoscaleInfo: (start, end) => {
      const prices = reviews.flatMap(({ open, close }) =>
        [open, close].flatMap((fill) =>
          fill && fill.index >= start && fill.index <= end ? [fill.price] : [],
        ),
      )
      return prices.length
        ? {
            priceRange: { minValue: Math.min(...prices), maxValue: Math.max(...prices) },
          }
        : null
    },
    attached: ({ requestUpdate }) => {
      if (
        !selected.open ||
        !selected.close ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return
      timer = window.setInterval(() => {
        dimmed = !dimmed
        requestUpdate()
      }, 600)
    },
    detached: () => window.clearInterval(timer),
  }
  series.attachPrimitive(primitive)
  return (detach: boolean) => {
    window.clearInterval(timer)
    if (detach) series.detachPrimitive(primitive)
  }
}
