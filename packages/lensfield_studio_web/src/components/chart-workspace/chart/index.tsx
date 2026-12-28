import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
} from 'lightweight-charts'
import type {
  AutoscaleInfo,
  CandlestickData,
  IChartApi,
  ISeriesApi,
  Logical,
  Time,
} from 'lightweight-charts'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { updateIndicators } from './indicators/chart'
import type { IndicatorHandles } from './indicators/chart'
import DevelopingStructureStatus from './indicators/segment/DevelopingStructureStatus'
import { createCrosshairSync, type CrosshairSync } from '../layout/crosshair-sync'
import { attachTradeReviews, focusTradeReview } from '../review/overlay'
import type { TradeReview } from '../review/review'
import { useDrawing } from '../drawing/useDrawing'
import DrawingStyleToolbar from '../drawing/DrawingStyleToolbar'

export type KlineChartData = CandlestickData<Time> & { volume?: number; hold?: number }
export type PriceLine = {
  id?: number
  title: string
  price: number
  color: string
  dashed: boolean
}

type KlineChartProps = {
  symbol: string
  active: boolean
  priceLines?: PriceLine[]
  data: KlineChartData[]
  review?: TradeReview
  otherReviews?: TradeReview[]
  className?: string
  enabledIndicators?: string[]
  selectingReplay?: boolean
  replayActive?: boolean
  onReplaySelect?: (index: number) => void
  lineAlertSelecting?: boolean
  onLineAlertCancel?: () => void
  onCreatePriceAlert?: (kind: 'price_up' | 'price_down', price: number) => void
  onUpdatePriceAlert?: (id: number, price: number) => void
  onReplayCancel?: () => void
  crosshairSync?: CrosshairSync
  onCrosshairTime?: (time: Time | null) => void
  panelId: number
  interval: number
}

const noIndicators: string[] = []
const noReviews: TradeReview[] = []

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function formatTime(time: Time) {
  if (typeof time === 'number') return timeFormatter.format(new Date(time * 1000))
  if (typeof time === 'string') return time
  return `${time.year}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`
}

/** Displays one candlestick series. Data must be ordered by time with no duplicates. */
export default function KlineChart({
  symbol,
  active,
  priceLines,
  data,
  review,
  otherReviews = noReviews,
  className = '',
  enabledIndicators = noIndicators,
  selectingReplay = false,
  replayActive = false,
  onReplaySelect,
  lineAlertSelecting = false,
  onLineAlertCancel,
  onCreatePriceAlert,
  onUpdatePriceAlert,
  onReplayCancel,
  crosshairSync,
  onCrosshairTime,
  panelId,
  interval,
}: KlineChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const fittedRef = useRef(false)
  const indicatorSeriesRef = useRef<IndicatorHandles>(new Map())
  const [selection, setSelection] = useState<{ index: number; x: number } | null>(null)
  const [alertPrice, setAlertPrice] = useState<number | null>(null)
  const [draggedLine, setDraggedLine] = useState<{ id: number; price: number } | null>(null)
  const dragLineRef = useRef<{ id: number; pointerId: number } | null>(null)
  const effectivePriceLines = priceLines?.map((line) =>
    draggedLine && draggedLine.id === line.id ? { ...line, price: draggedLine.price } : line,
  )
  const wasReplayingRef = useRef(false)
  const dataRef = useRef(data)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const indicatorSeries = indicatorSeriesRef.current
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#94a3b8', labelBackgroundColor: '#334155' },
        horzLine: { color: '#94a3b8', labelBackgroundColor: '#334155' },
      },
      kineticScroll: { mouse: !reducedMotion.matches, touch: !reducedMotion.matches },
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#64748b',
        attributionLogo: true,
      },
      grid: { vertLines: { color: '#f1f5f9' }, horzLines: { color: '#f1f5f9' } },
      rightPriceScale: { borderColor: '#e2e8f0' },
      timeScale: {
        borderColor: '#e2e8f0',
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: formatTime,
      },
      localization: { timeFormatter: formatTime },
    })
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#e05a5a',
      downColor: '#16a085',
      borderUpColor: '#e05a5a',
      borderDownColor: '#16a085',
      wickUpColor: '#e05a5a',
      wickDownColor: '#16a085',
    })
    chartRef.current = chart
    seriesRef.current = series
    const observer = new ResizeObserver(() => {
      chart.resize(container.clientWidth, container.clientHeight)
    })
    observer.observe(container)
    const updateMotionPreference = () => {
      chart.applyOptions({
        kineticScroll: { mouse: !reducedMotion.matches, touch: !reducedMotion.matches },
      })
    }
    reducedMotion.addEventListener('change', updateMotionPreference)

    return () => {
      observer.disconnect()
      reducedMotion.removeEventListener('change', updateMotionPreference)
      chartRef.current = null
      seriesRef.current = null
      for (const handle of indicatorSeries.values()) handle.dispose()
      indicatorSeries.clear()
      fittedRef.current = false
      chart.remove()
    }
  }, [])

  useDrawing(
    chartRef,
    seriesRef,
    containerRef,
    dataRef,
    symbol,
    interval,
    selectingReplay || replayActive,
  )

  useEffect(() => {
    const series = seriesRef.current
    if (!series || !effectivePriceLines?.length) return
    const prices = effectivePriceLines.map(({ price }) => price)
    const lines = effectivePriceLines.map(({ id: _id, dashed, ...options }) =>
      series.createPriceLine({
        ...options,
        lineWidth: 1,
        lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid,
        axisLabelVisible: true,
      }),
    )
    series.applyOptions({
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
        const info = original()
        if (!info?.priceRange) return info
        return {
          ...info,
          priceRange: {
            minValue: Math.min(info.priceRange.minValue, ...prices),
            maxValue: Math.max(info.priceRange.maxValue, ...prices),
          },
        }
      },
    })
    return () => {
      if (seriesRef.current !== series) return
      for (const line of lines) series.removePriceLine(line)
      series.applyOptions({ autoscaleInfoProvider: null })
    }
  }, [effectivePriceLines])

  useEffect(() => {
    dataRef.current = data
    seriesRef.current?.setData(
      data.map(({ volume, ...candle }) => ({
        ...candle,
        customValues:
          volume === undefined ? candle.customValues : { ...candle.customValues, volume },
      })),
    )
    if (data.length && !fittedRef.current) {
      chartRef.current?.timeScale().setVisibleLogicalRange({
        from: Math.max(0, data.length - 100) - 0.5,
        to: data.length + 4.5,
      })
      fittedRef.current = true
    }
    if (replayActive && !wasReplayingRef.current && data.length) {
      chartRef.current?.timeScale().setVisibleLogicalRange({
        from: Math.max(0, data.length - 100) - 0.5,
        to: data.length + 4.5,
      })
    }
    if (!replayActive && wasReplayingRef.current && !selectingReplay)
      chartRef.current?.timeScale().scrollToPosition(5, false)
    wasReplayingRef.current = replayActive
  }, [data, replayActive, selectingReplay])

  useEffect(() => {
    const chart = chartRef.current
    const series = seriesRef.current
    const container = containerRef.current
    if (!chart || !series || !container) return
    const sync = crosshairSync ?? createCrosshairSync()
    return sync.register({
      id: panelId,
      interval,
      chart,
      series,
      container,
      getData: () => dataRef.current,
      onCrosshairTime,
    })
  }, [crosshairSync, panelId, interval, onCrosshairTime])

  useEffect(() => {
    if (!selectingReplay) return
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCrosshairTime?.(null)
        onReplayCancel?.()
      }
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [selectingReplay, onReplayCancel, onCrosshairTime])

  function selectionAt(clientX: number) {
    const rect = containerRef.current?.getBoundingClientRect()
    const scale = chartRef.current?.timeScale()
    if (!rect || !scale) return null
    const offset = clientX - rect.left
    if (offset < 0 || offset >= scale.width()) return null
    const logical = scale.coordinateToLogical(offset)
    if (logical === null || logical < -0.5 || logical >= data.length - 0.5) return null
    const index = Math.round(logical)
    const x = scale.logicalToCoordinate(index as Logical)
    return x === null ? null : { index, x }
  }

  function alertPriceAt(clientY: number) {
    const rect = containerRef.current?.getBoundingClientRect()
    const series = seriesRef.current
    if (!rect || !series) return null
    const price = series.coordinateToPrice(clientY - rect.top)
    return price !== null && Number.isFinite(price) ? price : null
  }

  function priceLineAt(clientY: number) {
    const rect = containerRef.current?.getBoundingClientRect()
    const series = seriesRef.current
    if (!rect || !series || !priceLines?.length) return null
    const y = clientY - rect.top
    return (
      priceLines
        .filter((line): line is PriceLine & { id: number } => line.id !== undefined)
        .map((line) => ({ line, y: series.priceToCoordinate(line.price) }))
        .filter((item) => item.y !== null)
        .map((item) => ({ line: item.line, y: Number(item.y) }))
        .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0] ?? null
    )
  }

  function previewSelection(clientX: number | null) {
    const next = clientX === null ? null : selectionAt(clientX)
    setSelection(next)
    onCrosshairTime?.(next ? data[next.index].time : null)
  }

  useEffect(() => {
    if (chartRef.current && seriesRef.current)
      updateIndicators(
        chartRef.current,
        seriesRef.current,
        indicatorSeriesRef.current,
        enabledIndicators,
      )
  }, [enabledIndicators])

  useEffect(() => {
    const chart = chartRef.current
    const series = seriesRef.current
    if (!chart || !series || !review) return
    focusTradeReview(chart, series, review, data.length)
  }, [review, data.length])

  useEffect(() => {
    const chart = chartRef.current
    const series = seriesRef.current
    if (!chart || !series || !review) return
    const dispose = attachTradeReviews(chart, series, review, otherReviews)
    return () => {
      dispose?.(chartRef.current === chart)
    }
  }, [review, otherReviews])

  return (
    <div
      className={`relative size-full ${className}`}
      onPointerMoveCapture={(event) => {
        const drag = dragLineRef.current
        if (drag) {
          event.currentTarget.style.cursor = 'grabbing'
          const rect = containerRef.current?.getBoundingClientRect()
          const series = seriesRef.current
          if (!rect || !series) return
          const price = series.coordinateToPrice(event.clientY - rect.top)
          if (price !== null && Number.isFinite(price)) setDraggedLine({ id: drag.id, price })
          return
        }
        const hit = priceLineAt(event.clientY)
        event.currentTarget.style.cursor =
          hit &&
          Math.abs(
            hit.y - (event.clientY - (containerRef.current?.getBoundingClientRect().top ?? 0)),
          ) <= 10
            ? 'grab'
            : ''
      }}
      onPointerLeave={(event) => {
        if (!dragLineRef.current) event.currentTarget.style.cursor = ''
      }}
      onPointerDownCapture={(event) => {
        if (lineAlertSelecting || selectingReplay || replayActive || event.button !== 0) return
        if (event.target instanceof Element && event.target.closest('[role="toolbar"]')) return
        const rect = containerRef.current?.getBoundingClientRect()
        const series = seriesRef.current
        if (!rect || !series || !priceLines?.length) return
        const y = event.clientY - rect.top
        const hit = priceLineAt(event.clientY)
        if (!hit || Math.abs(hit.y - y) > 10) return
        event.stopPropagation()
        dragLineRef.current = { id: hit.line.id, pointerId: event.pointerId }
        event.currentTarget.style.cursor = 'grabbing'
        event.currentTarget.setPointerCapture(event.pointerId)
        setDraggedLine({ id: hit.line.id, price: hit.line.price })
      }}
      onPointerUpCapture={(event) => {
        const drag = dragLineRef.current
        if (!drag) return
        const price = draggedLine?.id === drag.id ? draggedLine.price : null
        dragLineRef.current = null
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId)
        if (price !== null) onUpdatePriceAlert?.(drag.id, price)
        setDraggedLine(null)
      }}
      onPointerCancelCapture={() => {
        dragLineRef.current = null
        setDraggedLine(null)
      }}
    >
      <div
        ref={containerRef}
        className="size-full"
        role="img"
        aria-label="K 线图，时间为北京时间，红色上涨、绿色下跌"
      />
      {enabledIndicators.includes('segment') && <DevelopingStructureStatus data={data} />}
      {!selectingReplay && !replayActive && (
        <DrawingStyleToolbar symbol={symbol} period={interval} active={active} />
      )}
      {selectingReplay && (
        <div
          className="absolute inset-0 z-20 cursor-crosshair"
          aria-label="选择回放起点：左键选择，右键或 Escape 取消"
          onPointerEnter={(event) => previewSelection(event.clientX)}
          onPointerMove={(event) => previewSelection(event.clientX)}
          onPointerLeave={() => previewSelection(null)}
          onPointerDownCapture={(event) => {
            if (event.button === 2) event.stopPropagation()
          }}
          onContextMenuCapture={(event) => {
            event.preventDefault()
            event.stopPropagation()
            previewSelection(null)
            onReplayCancel?.()
          }}
          onClick={(event) => {
            const selected = selectionAt(event.clientX)
            if (selected) {
              previewSelection(null)
              onReplaySelect?.(selected.index)
            }
          }}
        >
          {selection && (
            <div
              className="pointer-events-none absolute inset-y-0 right-0 border-l border-dashed border-teal-700 bg-teal-700/5"
              style={{ left: selection.x }}
            />
          )}
          <div className="pointer-events-none absolute top-3 left-1/2 w-max max-w-[95%] -translate-x-1/2 rounded-lg bg-slate-900/90 px-3 py-2 text-center text-xs text-white shadow-md">
            <span className="font-medium">选择回放起点</span>
            <span className="ml-2 border-l border-white/25 pl-2 text-slate-200">
              左键确认，右键或 Esc 取消
            </span>
          </div>
        </div>
      )}
      {lineAlertSelecting && (
        <div
          className="absolute inset-0 z-20 cursor-crosshair"
          aria-label="选择画线预警价格：左键确认，右键取消"
          onPointerMove={(event) => {
            const rect = containerRef.current?.getBoundingClientRect()
            const price = alertPriceAt(event.clientY)
            setAlertPrice(price)
            if (rect && price !== null)
              event.currentTarget.style.setProperty(
                '--alert-line-top',
                String(event.clientY - rect.top) + 'px',
              )
          }}
          onContextMenu={(event) => {
            event.preventDefault()
            event.stopPropagation()
            setAlertPrice(null)
            onLineAlertCancel?.()
          }}
          onClick={(event) => {
            const price = alertPriceAt(event.clientY)
            const latest = data.at(-1)?.close
            if (price !== null && latest !== undefined)
              onCreatePriceAlert?.(price >= latest ? 'price_up' : 'price_down', price)
            else onLineAlertCancel?.()
            setAlertPrice(null)
          }}
          style={{ '--alert-line-top': '50%' } as CSSProperties}
        >
          <div
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-600"
            style={{ top: 'var(--alert-line-top)' }}
          />
          {alertPrice !== null && (
            <div
              className="pointer-events-none absolute right-2 rounded bg-amber-600 px-2 py-1 text-xs font-semibold text-white shadow-sm"
              style={{ top: 'var(--alert-line-top)', transform: 'translateY(-50%)' }}
            >
              {alertPrice.toFixed(2)}
            </div>
          )}
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-md bg-slate-900/90 px-3 py-1.5 text-xs text-white shadow-md">
            左键创建价格预警，右键取消
          </div>
        </div>
      )}
    </div>
  )
}
