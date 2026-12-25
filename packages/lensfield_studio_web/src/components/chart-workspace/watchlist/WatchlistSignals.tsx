import { formatCandleTime, type CandleHistoryItem } from '../scanner/candle-history'
import {
  trendDirection,
  trendDirectionLabel,
  trendSegmentLabel,
} from '../scanner/opportunity-conclusion'
import { usePeriodAnalysis, type PeriodAnalysis } from '../scanner/usePeriodAnalysis'
import type { OpportunityFeed } from '../types'
import { contractLabel } from '../watchlists'

const volumeLabels = {
  high: '放量',
  extreme: '天量',
  normal: '未放量',
  unavailable: '量不足',
}

function ClosedCandles({ candles }: { candles: CandleHistoryItem[] }) {
  if (!candles.length) return <span>暂无形态</span>
  return (
    <ol aria-label="30F 已收盘包含和影线">
      {candles.map((item) => {
        const time = formatCandleTime(item.time)
        return (
          <li key={time} className="flex items-center justify-end gap-2">
            <span>{item.markers.join(' ')}</span>
            <time title={time} className="whitespace-nowrap tabular-nums text-slate-600">
              {time.replace(/^\d{4}[/-]/, '')}
            </time>
            <span
              className={`w-9 shrink-0 text-right ${item.volume === 'extreme' ? 'font-semibold text-orange-700' : item.volume === 'high' ? 'font-medium text-amber-700' : 'text-slate-500'}`}
              title={item.volume === 'unavailable' ? '成交量数据不足' : undefined}
            >
              {volumeLabels[item.volume]}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function PeriodSignals({ period, analysis }: { period: '30F' | '5F'; analysis: PeriodAnalysis }) {
  const { conclusion, segmentDirection, segmentType } = analysis
  const { ema20, ema120, status } = conclusion
  const direction = trendDirection(conclusion)
  const trendLabel = trendDirectionLabel(conclusion)
  const relation =
    ema20 === undefined || ema120 === undefined
      ? null
      : ema20 === ema120
        ? '='
        : ema20 > ema120
          ? '>'
          : '<'
  const unavailable =
    status === 'loading'
      ? '加载中…'
      : status === 'empty'
        ? '暂无 K 线'
        : status === 'error'
          ? '行情异常'
          : null
  return (
    <section aria-label={`${period} 信号`} className="space-y-0.5 px-3 py-1.5">
      <div className="flex flex-wrap items-center gap-x-2">
        <h4 className="font-semibold text-slate-800">{period} 趋势方向</h4>
        {trendLabel ? (
          <span
            className={`rounded px-1.5 font-semibold ${trendLabel.startsWith('多') ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-800'}`}
          >
            {trendLabel}
          </span>
        ) : (
          <span className="text-slate-500">
            {unavailable ?? (status === 'conflict' ? '信号冲突' : '待确认')}
          </span>
        )}
        {!unavailable && relation && (
          <span className="ml-auto text-slate-600">EMA20 {relation} EMA120</span>
        )}
      </div>
      {!unavailable && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-right [&>dt]:text-left [&>dt]:text-slate-500">
          <dt>最新线段结构</dt>
          <dd
            className={
              trendLabel?.startsWith('多')
                ? 'text-red-600'
                : trendLabel?.startsWith('空')
                  ? 'text-green-700'
                  : undefined
            }
          >
            {analysis.structure}
          </dd>
          {period === '30F' && (
            <>
              <dt>线段类型</dt>
              <dd title={analysis.developing}>
                {direction && segmentDirection
                  ? trendSegmentLabel(direction, segmentDirection, segmentType)
                  : analysis.developing}
              </dd>
              <dt>包含 / 影线</dt>
              <dd>
                <ClosedCandles candles={conclusion.recentCandles ?? []} />
              </dd>
            </>
          )}
        </dl>
      )}
    </section>
  )
}

export default function WatchlistSignals({
  symbol,
  feed,
}: {
  symbol: string
  feed: OpportunityFeed
}) {
  const thirty = usePeriodAnalysis(symbol, 1800, feed, 'watchlist')
  const five = usePeriodAnalysis(symbol, 300, feed, 'watchlist')
  return (
    <div className="divide-y divide-slate-100 text-xs leading-5 text-slate-700">
      <h3 className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-1 font-medium text-slate-600">
        合约信号
        <span className="truncate font-mono font-semibold text-slate-900">
          {contractLabel(symbol)}
        </span>
      </h3>
      <PeriodSignals period="30F" analysis={thirty} />
      <PeriodSignals period="5F" analysis={five} />
    </div>
  )
}
