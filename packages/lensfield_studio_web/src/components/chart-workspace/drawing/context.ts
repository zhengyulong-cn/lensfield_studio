import { createContext, useContext } from 'react'
import type { TwoPointDrawing, TwoPointDrawingTool } from './strategies/types'
import type { DrawingSyncStatus } from './sync'

export type StoredDrawing = TwoPointDrawing & {
  symbol: string
  period: number
  crossPeriod: boolean
}

export type DrawingState = {
  drawings: StoredDrawing[]
  readySymbols: string[]
  syncStatus: DrawingSyncStatus
  syncMessage?: string
  tool: TwoPointDrawingTool | null
  selected: string | null
  crossPeriod: boolean
  setTool: (tool: TwoPointDrawingTool | null) => void
  setSelected: (id: string | null) => void
  setCrossPeriod: (value: boolean) => void
  add: (item: StoredDrawing) => void
  update: (id: string, change: Partial<StoredDrawing>) => void
  remove: (id: string) => void
  removeBySymbol: (symbol: string) => void
}

export const DrawingContext = createContext<DrawingState | null>(null)

export function useDrawings() {
  const value = useContext(DrawingContext)
  if (!value) throw new Error('DrawingProvider is missing')
  return value
}

export function visibleDrawings(drawings: StoredDrawing[], symbol: string, period: number) {
  return drawings.filter(
    (item) => item.symbol === symbol && (item.crossPeriod || item.period === period),
  )
}
