import { useEffect, useMemo, useState } from 'react'
import KlineChart from './chart'
import { intervals } from './config'
import { contractLabel } from './watchlists'
import { mergeCandles } from './market'
import type { ChartMarketData } from './types'
import ReplayControls from './replay/ReplayControls'
import { advanceReplay, rewindReplay, startReplay } from './replay/replay'
import type { ReplayState } from './replay/replay'
import type { CrosshairSync } from './layout/crosshair-sync'

type ReplayMode = 'off' | 'selecting' | 'active'
type Props = {
  symbol: string
  interval: number
  enabledIndicators: string[]
  replayMode: ReplayMode
  onReplayModeChange: (mode: ReplayMode) => void
  market: ChartMarketData
  panelNumber?: number
  active: boolean
  onSelect: () => void
  crosshairSync?: CrosshairSync
  panelId: number
}

export default function ChartPane({
  symbol,
  interval,
  enabledIndicators,
  replayMode,
  onReplayModeChange,
  market,
  panelNumber,
  active,
  onSelect,
  crosshairSync,
  panelId,
}: Props) {
  return (
    <ChartPaneContent
      key={`${symbol}-${interval}`}
      symbol={symbol}
      interval={interval}
      enabledIndicators={enabledIndicators}
      replayMode={replayMode}
      onReplayModeChange={onReplayModeChange}
      market={market}
      panelNumber={panelNumber}
      active={active}
      onSelect={onSelect}
      crosshairSync={crosshairSync}
      panelId={panelId}
    />
  )
}

function ChartPaneContent({
  symbol,
  interval,
  enabledIndicators,
  replayMode,
  onReplayModeChange,
  market,
  panelNumber,
  active,
  onSelect,
  crosshairSync,
  panelId,
}: Props) {
  const [replay, setReplay] = useState<ReplayState | null>(null)
  const candles = useMemo(
    () => mergeCandles(market.history, market.live),
    [market.history, market.live],
  )
  const replaySnapshot = replay?.candles
  const replayIndex = replay?.index
  const replayCandles = useMemo(
    () =>
      replaySnapshot && replayIndex !== undefined
        ? replaySnapshot.slice(0, replayIndex + 1)
        : undefined,
    [replaySnapshot, replayIndex],
  )
  const visibleCandles = replayMode === 'active' && replayCandles ? replayCandles : candles
  const replaying = replayMode === 'active' && replay !== null
  useEffect(() => {
    if (!replaying || !replay.playing) return
    const timer = setInterval(() => {
      setReplay((current) => {
        if (!current || !current.playing) return current
        return advanceReplay(current)
      })
    }, 1000 / replay.speed)
    return () => clearInterval(timer)
  }, [replaying, replay?.playing, replay?.speed])

  return (
    <section
      aria-label={`K 线图，${contractLabel(symbol)}，${intervals.find((item) => item.value === interval)?.label}`}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-white"
    >
      <div className="z-[1] flex min-w-0 shrink-0 items-center gap-2 overflow-hidden px-3 py-2 text-xs whitespace-nowrap">
        {panelNumber !== undefined && (
          <button
            type="button"
            aria-label={`选择图表 ${panelNumber}`}
            aria-pressed={active}
            onClick={onSelect}
            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium focus-visible:outline-2 focus-visible:outline-indigo-600 ${active ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
          >
            {panelNumber}
          </button>
        )}
        <span className="font-semibold text-slate-800">{contractLabel(symbol)}</span>
        <span className="text-slate-500">
          {intervals.find((item) => item.value === interval)?.label}
        </span>
        <span className="text-slate-500">
          {replaying ? '回放中' : market.status}
          {!replaying && market.price !== null ? ` · 最新 ${market.price}` : ''}
        </span>
        {visibleCandles.length
          ? (() => {
              const candle = visibleCandles[visibleCandles.length - 1]
              return (
                <span className="hidden gap-2 text-slate-500 sm:flex">
                  <span>
                    开 <b className="font-medium text-slate-700">{candle.open}</b>
                  </span>
                  <span>
                    高 <b className="font-medium text-slate-700">{candle.high}</b>
                  </span>
                  <span>
                    低 <b className="font-medium text-slate-700">{candle.low}</b>
                  </span>
                  <span>
                    收{' '}
                    <b
                      className={
                        candle.close >= candle.open
                          ? 'font-medium text-red-600'
                          : 'font-medium text-green-700'
                      }
                    >
                      {candle.close}
                    </b>
                  </span>
                </span>
              )
            })()
          : null}
        {market.fetching && !market.pending && <span className="text-slate-400">更新中…</span>}
      </div>
      <div className="min-h-0 flex-1">
        {market.pending && !visibleCandles.length ? (
          <div
            role="status"
            className="flex h-full items-center justify-center text-sm text-slate-500"
          >
            正在加载行情…
          </div>
        ) : market.error && !visibleCandles.length ? (
          <div
            role="alert"
            className="flex h-full flex-col items-center justify-center gap-2 text-sm text-slate-500"
          >
            <span>行情加载失败</span>
            <button
              type="button"
              onClick={() => market.retry()}
              className="text-teal-700 underline underline-offset-4"
            >
              重试
            </button>
          </div>
        ) : visibleCandles.length ? (
          <KlineChart
            key={`${symbol}-${interval}`}
            data={visibleCandles}
            enabledIndicators={enabledIndicators}
            crosshairSync={crosshairSync}
            panelId={panelId}
            interval={interval}
            selectingReplay={replayMode === 'selecting'}
            replayActive={replaying}
            onReplayCancel={() => onReplayModeChange('off')}
            onReplaySelect={(index) => {
              setReplay(startReplay(candles, index))
              onReplayModeChange('active')
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            暂无 K 线数据
          </div>
        )}
      </div>
      {replaying && (
        <ReplayControls
          playing={replay.playing}
          speed={replay.speed}
          current={replay.index + 1}
          total={replay.candles.length}
          onToggle={() =>
            setReplay((current) => current && { ...current, playing: !current.playing })
          }
          onNext={() => setReplay((current) => current && advanceReplay(current, true))}
          onPrevious={() => setReplay((current) => current && rewindReplay(current))}
          onSpeedChange={(speed) => setReplay((current) => current && { ...current, speed })}
          onClose={() => {
            setReplay(null)
            onReplayModeChange('off')
          }}
        />
      )}
      {market.error && visibleCandles.length > 0 && (
        <div role="alert" className="px-3 py-1 text-xs text-amber-700">
          刷新失败，显示上次获取的数据。
        </div>
      )}
    </section>
  )
}
