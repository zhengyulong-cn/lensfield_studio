import { Spinner } from '@radix-ui/themes'
import { interactive } from './controls'
import { useEffect, useMemo, useState } from 'react'
import KlineChart, { type KlineChartData } from './chart'
import { intervals } from './config'
import { contractLabel } from './watchlists'
import { mergeCandles } from './market'
import type { ChartMarketData } from './types'
import ReplayControls from './replay/ReplayControls'
import { advanceReplay, rewindReplay, startReplay } from './replay/replay'
import type { ReplayState } from './replay/replay'
import { resolveCrosshairBar, type CrosshairSync } from './layout/crosshair-sync'
import { reviewWarning } from './review/review'

type ReplayMode = 'off' | 'selecting' | 'active'
type Props = {
  contractName?: string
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
  lineAlertSelecting: boolean
  onLineAlertCancel: () => void
  onCreatePriceAlert: (kind: 'price_up' | 'price_down', price: number) => void
  onUpdatePriceAlert: (id: number, price: number) => void
}

export default function ChartPane({
  contractName,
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
  lineAlertSelecting,
  onLineAlertCancel,
  onCreatePriceAlert,
  onUpdatePriceAlert,
}: Props) {
  return (
    <ChartPaneContent
      key={`${symbol}-${interval}-${market.review?.id ?? 'live'}`}
      contractName={contractName}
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
      lineAlertSelecting={lineAlertSelecting}
      onLineAlertCancel={onLineAlertCancel}
      onCreatePriceAlert={onCreatePriceAlert}
      onUpdatePriceAlert={onUpdatePriceAlert}
    />
  )
}

function ChartPaneContent({
  contractName,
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
  lineAlertSelecting,
  onLineAlertCancel,
  onCreatePriceAlert,
  onUpdatePriceAlert,
}: Props) {
  const [replay, setReplay] = useState<ReplayState | null>(null)
  const [crosshairTime, setCrosshairTime] = useState<KlineChartData['time'] | null>(null)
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

  const code = contractLabel(symbol)
  const period = intervals.find((item) => item.value === interval)?.label
  // Resolve against the current frame so live replacements and replay steps stay in sync.
  const hovered =
    crosshairTime === null
      ? null
      : resolveCrosshairBar(visibleCandles, crosshairTime, interval, interval)
  const candle = hovered ?? visibleCandles.at(-1)
  const candleIndex = candle ? visibleCandles.indexOf(candle) : -1
  const previousClose = candleIndex > 0 ? visibleCandles[candleIndex - 1].close : null
  const change =
    candle && previousClose != null && previousClose > 0
      ? ((candle.close - previousClose) / previousClose) * 100
      : null
  const amplitude =
    candle && previousClose != null && previousClose > 0
      ? ((candle.high - candle.low) / previousClose) * 100
      : null
  const priceColor =
    candle && candle.close >= candle.open
      ? 'font-medium text-red-600'
      : 'font-medium text-green-700'
  const live = market.status === '实时更新'
  const warning = market.review && reviewWarning(market.review)

  return (
    <section
      aria-label={`K 线图，${code}，${period}`}
      className="@container relative flex min-h-0 min-w-0 flex-1 flex-col bg-white"
    >
      <div
        className={`flex min-h-9 min-w-0 shrink-0 items-center gap-x-1.5 gap-y-0.5 px-2 py-1 text-[11px] whitespace-nowrap tabular-nums @max-[820px]:flex-wrap @min-[575px]:gap-x-2 @min-[575px]:px-2.5 @min-[575px]:text-xs ${panelNumber && active ? 'bg-teal-50/60' : ''}`}
      >
        {panelNumber !== undefined && (
          <button
            type="button"
            aria-label={`选择图表 ${panelNumber}`}
            aria-pressed={active}
            onClick={onSelect}
            className={`${interactive} size-5 shrink-0 rounded text-[11px]! font-semibold! ${active ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
          >
            {panelNumber}
          </button>
        )}
        {contractName && contractName !== code && (
          <span
            className="hidden max-w-32 truncate text-sm font-semibold text-slate-950 @min-[660px]:block"
            title={contractName}
          >
            {contractName}
          </span>
        )}
        <span className="font-mono text-[13px] font-semibold text-slate-800">{code}</span>
        <span className="text-slate-500">{period}</span>
        {!replaying && market.price !== null && (
          <span className="border-l border-slate-200 pl-2 text-slate-500">
            最新 <b className="font-semibold text-slate-900">{market.price}</b>
          </span>
        )}
        {market.review?.open && market.review.close && (
          <span className="border-l border-slate-200 pl-2 text-slate-500">
            持仓覆盖 {market.review.close.index - market.review.open.index + 1} 根 K 线
          </span>
        )}
        {candle && (
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 border-slate-200 text-slate-500 @max-[820px]:order-last @max-[820px]:w-full @min-[575px]:gap-x-3 @min-[820px]:border-l @min-[820px]:pl-2">
            <span>
              开 <b className={priceColor}>{candle.open}</b>
            </span>
            <span>
              高 <b className={priceColor}>{candle.high}</b>
            </span>
            <span>
              低 <b className={priceColor}>{candle.low}</b>
            </span>
            <span>
              收 <b className={priceColor}>{candle.close}</b>
            </span>
            <span>
              涨幅{' '}
              <b
                className={
                  change === null
                    ? 'font-medium text-slate-700'
                    : change >= 0
                      ? 'font-medium text-red-600'
                      : 'font-medium text-green-700'
                }
              >
                {change === null ? '—' : `${change.toFixed(2)}%`}
              </b>
            </span>
            <span>
              振幅{' '}
              <b className="font-medium text-slate-700">
                {amplitude === null ? '—' : `${amplitude.toFixed(2)}%`}
              </b>
            </span>
            <span className="flex gap-x-2 @max-[440px]:basis-full @min-[575px]:gap-x-3">
              <span>
                成交量 <b className="font-medium text-slate-700">{candle.volume ?? '—'}</b>
              </span>
              <span>
                持仓量 <b className="font-medium text-slate-700">{candle.hold ?? '—'}</b>
              </span>
            </span>
          </span>
        )}
        <span className="ml-auto flex min-w-0 items-center gap-1.5 text-[11px] text-slate-500">
          {market.fetching && !market.pending && (
            <>
              <Spinner size="1" />
              更新中…
            </>
          )}
          <span
            aria-hidden="true"
            className={`size-1.5 shrink-0 rounded-full ${replaying ? 'bg-sky-500' : live ? 'bg-teal-600' : 'bg-slate-400'}`}
          />
          <span className="truncate" title={replaying ? '回放中' : market.status}>
            {replaying ? '回放中' : market.status}
          </span>
        </span>
      </div>
      <div className="min-h-0 flex-1">
        {market.pending && !visibleCandles.length ? (
          <div
            role="status"
            className="flex h-full items-center justify-center text-sm text-slate-500"
          >
            <Spinner size="2" className="mr-2" />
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
              className={`${interactive} rounded-md bg-teal-50 px-3 py-1.5 text-sm! text-teal-800 hover:bg-teal-100`}
            >
              重试
            </button>
          </div>
        ) : visibleCandles.length ? (
          <KlineChart
            symbol={symbol}
            active={active}
            priceLines={replayMode === 'off' ? market.priceLines : undefined}
            data={visibleCandles}
            review={market.review}
            otherReviews={market.otherReviews}
            enabledIndicators={enabledIndicators}
            crosshairSync={crosshairSync}
            onCrosshairTime={setCrosshairTime}
            panelId={panelId}
            interval={interval}
            selectingReplay={replayMode === 'selecting'}
            replayActive={replaying}
            onReplayCancel={() => onReplayModeChange('off')}
            lineAlertSelecting={lineAlertSelecting}
            onLineAlertCancel={onLineAlertCancel}
            onCreatePriceAlert={onCreatePriceAlert}
            onUpdatePriceAlert={onUpdatePriceAlert}
            onReplaySelect={(index) => {
              setReplay(startReplay(candles, index))
              onReplayModeChange('active')
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            {market.review ? '暂无该合约的 K 线数据，请先同步行情' : '暂无 K 线数据'}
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
      {warning && visibleCandles.length > 0 && (
        <div role="status" className="px-3 py-1 text-xs text-amber-700">
          {warning}，请核对成交时间或同步历史行情。
        </div>
      )}
      {market.error && visibleCandles.length > 0 && (
        <div role="alert" className="px-3 py-1 text-xs text-amber-700">
          刷新失败，显示上次获取的数据。
        </div>
      )}
    </section>
  )
}
