import { useMemo } from 'react'
import ChartPane from '../ChartPane'
import type { ChartMarketData } from '../types'
import type { LayoutAction, LayoutState } from './layout'
import { layoutCounts } from './layout'
import { createCrosshairSync } from './crosshair-sync'

type Props = {
  contractName?: string
  symbol: string
  layout: LayoutState
  onLayoutAction: (action: LayoutAction) => void
  markets: Record<number, ChartMarketData>
  replayMode: 'off' | 'selecting' | 'active'
  onReplayModeChange: (mode: 'off' | 'selecting' | 'active') => void
  lineAlertSelecting: boolean
  onLineAlertCancel: () => void
  onCreatePriceAlert: (kind: 'price_up' | 'price_down', price: number) => void
  onUpdatePriceAlert: (id: number, price: number) => void
}

export default function ChartGrid({
  contractName,
  symbol,
  layout,
  onLayoutAction,
  markets,
  replayMode,
  onReplayModeChange,
  lineAlertSelecting,
  onLineAlertCancel,
  onCreatePriceAlert,
  onUpdatePriceAlert,
}: Props) {
  const crosshairSync = useMemo(() => createCrosshairSync(), [])
  const visiblePanels = layout.panels.slice(0, layoutCounts[layout.layout])
  const activeId = visiblePanels.some((panel) => panel.id === layout.activeId)
    ? layout.activeId
    : visiblePanels[0].id
  return (
    <div
      className={`grid min-h-0 min-w-0 flex-1 gap-px bg-slate-200 ${layout.layout === '1x2' ? 'grid-cols-2 grid-rows-1' : layout.layout === '2x1' ? 'grid-cols-1 grid-rows-2' : layout.layout === '2x2' ? 'grid-cols-2 grid-rows-2' : 'grid-cols-1 grid-rows-1'}`}
    >
      {visiblePanels.map((panel, index) => (
        <div
          key={panel.id}
          role="group"
          aria-label={`图表 ${index + 1}`}
          onPointerDownCapture={() => onLayoutAction({ type: 'select', id: panel.id })}
          className="relative flex min-h-0 min-w-0 overflow-hidden bg-white"
        >
          <ChartPane
            contractName={contractName}
            symbol={symbol}
            interval={panel.period}
            enabledIndicators={panel.indicators}
            replayMode={layout.layout === 'single' ? replayMode : 'off'}
            onReplayModeChange={onReplayModeChange}
            market={markets[panel.period]}
            panelNumber={layout.layout === 'single' ? undefined : index + 1}
            active={panel.id === activeId}
            onSelect={() => onLayoutAction({ type: 'select', id: panel.id })}
            crosshairSync={layout.layout === 'single' ? undefined : crosshairSync}
            panelId={panel.id}
            lineAlertSelecting={lineAlertSelecting && panel.id === activeId}
            onLineAlertCancel={onLineAlertCancel}
            onCreatePriceAlert={onCreatePriceAlert}
            onUpdatePriceAlert={onUpdatePriceAlert}
          />
          {layout.layout !== 'single' && panel.id === activeId && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 ring-1 ring-teal-600 ring-inset"
            />
          )}
        </div>
      ))}
    </div>
  )
}
