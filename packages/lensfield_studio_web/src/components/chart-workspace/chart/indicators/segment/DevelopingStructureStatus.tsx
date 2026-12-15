import { useMemo } from 'react'
import type { CandlestickData, Time } from 'lightweight-charts'
import { calculateDevelopingStructure } from './developing-structure'
import { calculateSegments } from './segment'
import { formatStructureLabel, isResistanceStructure } from './structure'

export default function DevelopingStructureStatus({ data }: { data: CandlestickData<Time>[] }) {
  const status = useMemo(() => calculateDevelopingStructure(data, calculateSegments(data)), [data])
  let detail: string
  let structure: string | undefined
  let structureKind: 1 | -1 | undefined
  let resistance = false
  if (status.type === 'unavailable') detail = '暂无构筑段信号'
  else if (status.type === 'conflict') detail = '看涨与看跌信号冲突，等待下一根 K 线'
  else {
    const direction = status.direction === 'up' ? '上涨' : '下跌'
    detail = `构筑${direction}段${status.type === 'signal' ? '潜在反转' : '延续'}`
    structure = status.structure
      ? formatStructureLabel(status.structure)
      : status.insufficientData
        ? '历史数据不足'
        : '没有结构'
    structureKind = status.structure?.kind
    resistance = !!status.structure && isResistanceStructure(status.structure)
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute right-[70px] bottom-8 z-10 max-w-[calc(100%-5rem)] rounded-md border border-slate-200 bg-white/95 px-2 py-1 text-[11px] leading-4 text-slate-700 shadow-xs @min-[600px]:text-xs"
    >
      {detail}
      {structure && (
        <>
          <span className="mx-1.5 text-slate-300">|</span>
          <span
            className={
              resistance
                ? 'text-orange-700'
                : structureKind === -1
                  ? 'text-red-600'
                  : structureKind === 1
                    ? 'text-green-700'
                    : undefined
            }
          >
            {structure}
          </span>
        </>
      )}
    </div>
  )
}
