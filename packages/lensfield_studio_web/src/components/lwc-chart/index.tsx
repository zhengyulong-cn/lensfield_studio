import { CandlestickSeries, ColorType, CrosshairMode, createChart } from 'lightweight-charts'
import type { CandlestickData, IChartApi, ISeriesApi, Time } from 'lightweight-charts'
import { useEffect, useRef } from 'react'
import { updateIndicators } from './indicators/chart'
import type { IndicatorHandles } from './indicators/chart'
import DevelopingStructureStatus from './DevelopingStructureStatus'

export type KlineChartData = CandlestickData<Time>

type KlineChartProps = {
  data: KlineChartData[]
  className?: string
  enabledIndicators?: string[]
}

const noIndicators: string[] = []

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
  data,
  className = '',
  enabledIndicators = noIndicators,
}: KlineChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const fittedRef = useRef(false)
  const indicatorSeriesRef = useRef<IndicatorHandles>(new Map())

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const indicatorSeries = indicatorSeriesRef.current
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      crosshair: { mode: CrosshairMode.Normal },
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

  useEffect(() => {
    seriesRef.current?.setData(data)
    if (data.length && !fittedRef.current) {
      chartRef.current?.timeScale().setVisibleLogicalRange({
        from: Math.max(0, data.length - 200) - 0.5,
        to: data.length + 4.5,
      })
      fittedRef.current = true
    }
  }, [data])

  useEffect(() => {
    if (chartRef.current && seriesRef.current)
      updateIndicators(
        chartRef.current,
        seriesRef.current,
        indicatorSeriesRef.current,
        enabledIndicators,
      )
  }, [enabledIndicators])

  return (
    <div className={`relative size-full ${className}`}>
      <div
        ref={containerRef}
        className="size-full"
        role="img"
        aria-label="K 线图，时间为北京时间，红色上涨、绿色下跌"
      />
      {enabledIndicators.includes('segment') && <DevelopingStructureStatus data={data} />}
    </div>
  )
}
