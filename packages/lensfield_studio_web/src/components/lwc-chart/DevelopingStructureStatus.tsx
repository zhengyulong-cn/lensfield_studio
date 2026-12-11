import { useMemo } from 'react'
import type { CandlestickData, Time } from 'lightweight-charts'
import { calculateDevelopingStructure } from './indicators/developing-structure'
import { calculateSegments } from './indicators/segment'
import { formatStructureLabel } from './indicators/structure'

export default function DevelopingStructureStatus({ data }: { data: CandlestickData<Time>[] }) {
  const status = useMemo(() => calculateDevelopingStructure(data, calculateSegments(data)), [data])
  let detail: string
  if (status.type === 'unavailable') detail = '暂无构筑段信号'
  else if (status.type === 'conflict') detail = '看涨与看跌信号冲突，等待下一根 K 线'
  else {
    const direction = status.direction === 'up' ? '上涨' : '下跌'
    detail = `构筑${direction}段${status.type === 'signal' ? '潜在反转' : '延续'}`
    if (status.type === 'signal') {
      const structure = status.structure
        ? formatStructureLabel(status.structure)
        : status.insufficientData
          ? '历史数据不足'
          : '没有结构'
      detail += ` · ${structure}`
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute right-16 bottom-8 z-10 max-w-[calc(100%-5rem)] rounded-md border border-slate-200 bg-white/95 px-3 py-2 text-xs text-slate-700 shadow-sm"
    >
      {detail}
    </div>
  )
}
