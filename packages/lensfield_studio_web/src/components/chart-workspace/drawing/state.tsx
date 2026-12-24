import { useMemo, useState, type ReactNode } from 'react'
import type { TwoPointDrawingTool } from './strategies/types'
import { DrawingContext, type DrawingState, type StoredDrawing } from './context'

export function DrawingProvider({ children }: { children: ReactNode }) {
  const [drawings, setDrawings] = useState<StoredDrawing[]>([])
  const [tool, setTool] = useState<TwoPointDrawingTool | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [crossPeriod, setCrossPeriod] = useState(false)
  const value = useMemo<DrawingState>(
    () => ({
      drawings,
      tool,
      selected,
      crossPeriod,
      setTool,
      setSelected,
      setCrossPeriod,
      add: (item) => setDrawings((current) => [...current, item]),
      update: (id, change) =>
        setDrawings((current) =>
          current.map((item) => (item.id === id ? { ...item, ...change } : item)),
        ),
      remove: (id) => {
        setDrawings((current) => current.filter((item) => item.id !== id))
        setSelected((current) => (current === id ? null : current))
      },
      removeBySymbol: (symbol) => {
        setDrawings((current) => current.filter((item) => item.symbol !== symbol))
        setSelected((current) =>
          drawings.some((item) => item.id === current && item.symbol === symbol) ? null : current,
        )
      },
    }),
    [drawings, tool, selected, crossPeriod],
  )
  return <DrawingContext.Provider value={value}>{children}</DrawingContext.Provider>
}
