import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { TwoPointDrawingTool } from './strategies/types'
import { DrawingContext, type DrawingState } from './context'
import { DrawingSync, type DrawingSnapshot } from './sync'

export function DrawingProvider({ children, symbol }: { children: ReactNode; symbol: string }) {
  const [snapshot, setSnapshot] = useState<DrawingSnapshot>({
    drawings: [],
    readySymbols: [],
    status: 'connecting',
  })
  const sync = useRef<DrawingSync | null>(null)
  const [tool, setTool] = useState<TwoPointDrawingTool | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [crossPeriod, setCrossPeriod] = useState(false)
  useEffect(() => {
    const client = new DrawingSync(setSnapshot)
    sync.current = client
    client.start()
    return () => {
      sync.current = null
      client.stop()
    }
  }, [])
  useEffect(() => {
    sync.current?.select(symbol)
  }, [symbol])
  const { drawings, readySymbols, status, message } = snapshot
  const value = useMemo<DrawingState>(
    () => ({
      drawings,
      readySymbols,
      syncStatus: status,
      syncMessage: message,
      tool,
      selected,
      crossPeriod,
      setTool,
      setSelected,
      setCrossPeriod,
      add: (item) => {
        const current = sync.current?.current() ?? []
        sync.current?.replace(item.symbol, [
          ...current.filter((drawing) => drawing.symbol === item.symbol),
          item,
        ])
      },
      update: (id, change) => {
        const current = sync.current?.current() ?? []
        const item = current.find((drawing) => drawing.id === id)
        if (!item) return
        sync.current?.replace(
          item.symbol,
          current
            .filter((drawing) => drawing.symbol === item.symbol)
            .map((drawing) => (drawing.id === id ? { ...drawing, ...change } : drawing)),
        )
      },
      remove: (id) => {
        const current = sync.current?.current() ?? []
        const item = current.find((drawing) => drawing.id === id)
        if (item)
          sync.current?.replace(
            item.symbol,
            current.filter((drawing) => drawing.symbol === item.symbol && drawing.id !== id),
          )
        setSelected((current) => (current === id ? null : current))
      },
      removeBySymbol: (symbol) => {
        const current = sync.current?.current() ?? []
        sync.current?.replace(symbol, [])
        setSelected((selectedId) =>
          current.some((item) => item.id === selectedId && item.symbol === symbol)
            ? null
            : selectedId,
        )
      },
    }),
    [drawings, readySymbols, status, message, tool, selected, crossPeriod],
  )
  return <DrawingContext.Provider value={value}>{children}</DrawingContext.Provider>
}
