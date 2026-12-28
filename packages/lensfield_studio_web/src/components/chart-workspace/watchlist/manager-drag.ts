import type { Watchlist } from '../types'

export function moveDraftContract(
  lists: Watchlist[],
  sourceId: number,
  symbol: string,
  targetId: number,
  targetIndex: number,
): Watchlist[] {
  const source = lists.find((list) => list.id === sourceId)
  const target = lists.find((list) => list.id === targetId)
  if (!source || !target || !source.symbols.includes(symbol)) return lists
  if (sourceId !== targetId && target.symbols.includes(symbol)) return lists
  const originalIndex = source.symbols.indexOf(symbol)
  const insertionIndex = Math.max(0, Math.min(target.symbols.length, targetIndex))
  return lists.map((list) => {
    if (sourceId === targetId && list.id === sourceId) {
      const symbols = list.symbols.filter((item) => item !== symbol)
      symbols.splice(
        insertionIndex > originalIndex ? insertionIndex - 1 : insertionIndex,
        0,
        symbol,
      )
      return { ...list, symbols }
    }
    if (list.id === sourceId)
      return { ...list, symbols: list.symbols.filter((item) => item !== symbol) }
    if (list.id === targetId) {
      const symbols = [...list.symbols]
      symbols.splice(insertionIndex, 0, symbol)
      return { ...list, symbols }
    }
    return list
  })
}
