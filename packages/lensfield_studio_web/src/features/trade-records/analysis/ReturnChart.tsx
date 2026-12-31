import { useEffect, useRef, useState } from 'react'
import { SegmentedControl } from '@radix-ui/themes'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { init, use as registerCharts, graphic } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import type { TradeStats } from './statistics'
import { money } from './format'

registerCharts([BarChart, LineChart, GridComponent, TooltipComponent, CanvasRenderer])

const modes = { cumulative: '累计收益', daily: '每日收益' }
type Mode = keyof typeof modes

function chartPoints(stats: TradeStats, mode: Mode) {
  if (mode === 'daily') {
    return Array.from(stats.days.values())
      .filter((day) => day.trades.length > day.missing)
      .map((day) => ({
        axis: day.day,
        detail: day.day + '  ·  ' + (day.trades.length - day.missing) + ' 笔',
        value: day.net,
      }))
  }
  return stats.points.map(({ record, net, cumulative }, index) => ({
    axis: String(index + 1),
    detail: `#${record.trade.id}  ${record.trade.contract}  ·  ${record.time}\n交易日 ${record.day}  ·  本笔 ${money(net, true)} 元`,
    value: cumulative,
  }))
}

export default function ReturnChart({ stats }: { stats: TradeStats }) {
  const [mode, setMode] = useState<Mode>('cumulative')
  const container = useRef<HTMLDivElement>(null)
  const hasPoints = stats.points.length > 0
  useEffect(() => {
    const node = container.current
    if (!node || !hasPoints) return
    const chart = init(node)
    const points = chartPoints(stats, mode)
    const cumulative = mode === 'cumulative'
    chart.setOption({
      animation: false,
      grid: { left: 12, right: 22, top: 22, bottom: 14, containLabel: true },
      textStyle: { fontFamily: 'system-ui, sans-serif', color: '#64748b' },
      tooltip: {
        trigger: 'axis',
        confine: true,
        renderMode: 'richText',
        transitionDuration: 0,
        backgroundColor: '#fff',
        borderColor: '#e2e8f0',
        padding: 12,
        textStyle: { fontSize: 12, color: '#334155', lineHeight: 21 },
        axisPointer: { lineStyle: { color: '#94a3b8', type: 'dashed' } },
        formatter: ([point]: { dataIndex: number }[]) => {
          const item = points[point.dataIndex]
          return item.detail + '\n' + modes[mode] + '  ' + money(item.value, true) + ' 元'
        },
      },
      xAxis: {
        type: 'category',
        boundaryGap: !cumulative || points.length === 1,
        data: points.map((point) => point.axis),
        axisTick: { show: false },
        axisLine: { onZero: false, lineStyle: { color: '#cbd5e1' } },
        axisLabel: { hideOverlap: true, margin: 12, color: '#64748b', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitNumber: 5,
        axisLabel: { color: '#64748b', fontSize: 11, hideOverlap: true },
        splitLine: { lineStyle: { type: 'dashed', color: '#e2e8f0' } },
      },
      series: [
        cumulative
          ? {
              type: 'line',
              name: modes[mode],
              data: points.map(({ value }) => value / 100),
              showSymbol: points.length < 10,
              symbol: 'circle',
              symbolSize: 6,
              lineStyle: { color: '#0d9488', width: 2.5 },
              itemStyle: { color: '#0d9488' },
              areaStyle: {
                color: new graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: 'rgba(13,148,136,0.20)' },
                  { offset: 1, color: 'rgba(13,148,136,0.015)' },
                ]),
              },
            }
          : {
              type: 'bar',
              name: modes[mode],
              barMaxWidth: 30,
              data: points.map(({ value }) => ({
                value: value / 100,
                itemStyle: { color: value > 0 ? '#dc2626' : value < 0 ? '#15803d' : '#94a3b8' },
              })),
            },
      ],
    })
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(node)
    return () => {
      resize.disconnect()
      chart.dispose()
    }
  }, [stats, mode, hasPoints])

  return (
    <section className="flex min-h-0 min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-xs">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <h2 className="font-semibold text-slate-950">收益曲线</h2>
        <SegmentedControl.Root
          size="1"
          aria-label="收益曲线类型"
          value={mode}
          onValueChange={(value) => setMode(value as Mode)}
        >
          {Object.entries(modes).map(([key, label]) => (
            <SegmentedControl.Item key={key} value={key} className="cursor-pointer!">
              {label}
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
      </header>
      <p className="mt-3 flex flex-wrap items-center gap-2 px-4 text-xs text-slate-500">
        {mode === 'cumulative' ? (
          <span className="h-0.5 w-4 rounded bg-teal-600" />
        ) : (
          <span className="flex gap-1" aria-label="盈利红色，亏损绿色">
            <span className="size-2 rounded-sm bg-red-600" />
            <span className="size-2 rounded-sm bg-green-700" />
          </span>
        )}
        {modes[mode]}（元） · 已扣手续费
        <span className="ml-auto">
          {mode === 'daily' ? '按交易日汇总' : `按平仓顺序 · ${stats.points.length} 笔`}
        </span>
      </p>
      {hasPoints ? (
        <div
          ref={container}
          role="img"
          aria-label={modes[mode] + (mode === 'daily' ? '柱状图' : '折线图') + '，单位为元'}
          className="my-2 min-h-72 flex-1 sm:min-h-80"
        />
      ) : (
        <p className="grid min-h-72 flex-1 place-items-center px-4 text-center text-sm text-slate-500">
          暂无已平仓且已填写盈亏的交易
        </p>
      )}
    </section>
  )
}
