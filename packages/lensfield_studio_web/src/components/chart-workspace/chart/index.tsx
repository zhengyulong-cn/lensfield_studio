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
import { useEffect, useRef, useState } from 'react'
import { updateIndicators } from './indicators/chart'
import type { IndicatorHandles } from './indicators/chart'
import DevelopingStructureStatus from './indicators/segment/DevelopingStructureStatus'
import { createCrosshairSync, type CrosshairSync } from '../layout/crosshair-sync'
import { attachTradeReviews, focusTradeReview } from '../review/overlay'
import type { TradeReview } from '../review/review'
import { useDrawing } from '../drawing/useDrawing'
import DrawingStyleToolbar from '../drawing/DrawingStyleToolbar'

export type KlineChartData = CandlestickData<Time> & { volume?: number; hold?: number }
export type PriceLine = { title: string; price: number; color: string; dashed: boolean }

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
    if (!series || !priceLines?.length) return
    const prices = priceLines.map(({ price }) => price)
    const lines = priceLines.map(({ dashed, ...options }) =>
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
  }, [priceLines])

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
    <div className={`relative size-full ${className}`}>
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
    </div>
  )
}
