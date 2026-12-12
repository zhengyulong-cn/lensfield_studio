export type ChartLayout = 'single' | '1x2' | '2x1' | '2x2'
export type ChartPanel = { id: number; period: number; indicators: string[] }
export type LayoutState = { layout: ChartLayout; panels: ChartPanel[]; activeId: number }
export type LayoutAction =
  | { type: 'layout'; layout: ChartLayout }
  | { type: 'select'; id: number }
  | { type: 'period'; period: number }
  | { type: 'indicator'; id: string; enabled: boolean }

export const layoutCounts: Record<ChartLayout, number> = { single: 1, '1x2': 2, '2x1': 2, '2x2': 4 }
const defaultIndicators = ['volume', 'segment', 'ema', 'macd']
export const initialLayoutState: LayoutState = {
  layout: 'single',
  activeId: 0,
  panels: Array.from({ length: 4 }, (_, id) => ({
    id,
    period: 300,
    indicators: [...defaultIndicators],
  })),
}

/** One market subscription per visible period, regardless of how many charts use it. */
export function visiblePeriods(state: LayoutState): Set<number> {
  return new Set(state.panels.slice(0, layoutCounts[state.layout]).map((panel) => panel.period))
}

export function reduceLayout(state: LayoutState, action: LayoutAction): LayoutState {
  if (action.type === 'layout') {
    if (action.layout === state.layout) return state
    const visible = state.panels.slice(0, layoutCounts[action.layout])
    return {
      ...state,
      layout: action.layout,
      activeId: visible.some((panel) => panel.id === state.activeId)
        ? state.activeId
        : visible[0].id,
    }
  }
  if (action.type === 'select') {
    if (action.id === state.activeId) return state
    return state.panels.slice(0, layoutCounts[state.layout]).some((panel) => panel.id === action.id)
      ? { ...state, activeId: action.id }
      : state
  }
  const current = state.panels.find((panel) => panel.id === state.activeId)
  if (
    !current ||
    (action.type === 'period' && current.period === action.period) ||
    (action.type === 'indicator' && current.indicators.includes(action.id) === action.enabled)
  )
    return state
  return {
    ...state,
    panels: state.panels.map((panel) => {
      if (panel.id !== state.activeId) return panel
      if (action.type === 'period') return { ...panel, period: action.period }
      return {
        ...panel,
        indicators: action.enabled
          ? [...new Set([...panel.indicators, action.id])]
          : panel.indicators.filter((id) => id !== action.id),
      }
    }),
  }
}
