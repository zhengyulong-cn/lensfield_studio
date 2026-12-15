import type { CandlestickData, HistogramData, LineData, Time } from 'lightweight-charts'
import { calculateEma } from './ema'
import { calculateMacd } from './macd'

export type IndicatorLine = {
  id: string
  label: string
  color: string
  type?: 'line' | 'histogram'
  calculate: (data: CandlestickData<Time>[]) => (LineData<Time> | HistogramData<Time>)[]
}

export type Indicator = {
  id: string
  label: string
  description: string
  placement: 'overlay' | 'pane'
  lines: IndicatorLine[]
  kind?: 'segment' | 'signals' | 'volume' | 'adx'
}

/** Add new indicator definitions here to make them available in the toolbar. */
export const indicators: Indicator[] = [
  {
    id: 'volume',
    label: '成交量',
    description: '主图叠加 · 独立刻度',
    placement: 'overlay',
    kind: 'volume',
    lines: [],
  },
  {
    id: 'segment',
    label: '线段',
    description: '局部高低点 · 拐点区域',
    placement: 'overlay',
    kind: 'segment',
    lines: [],
  },
  {
    id: 'candle-signals',
    label: '反包与长影线',
    description: 'K 线形态标记',
    placement: 'overlay',
    kind: 'signals',
    lines: [],
  },
  {
    id: 'ema',
    label: 'EMA',
    description: 'EMA 20 / 120',
    placement: 'overlay',
    lines: [
      {
        id: 'ema20',
        label: 'EMA 20',
        color: '#ea8a22',
        calculate: (data) => calculateEma(data, 20),
      },
      {
        id: 'ema120',
        label: 'EMA 120',
        color: '#6366f1',
        calculate: (data) => calculateEma(data, 120),
      },
    ],
  },
  {
    id: 'macd',
    label: 'MACD',
    description: 'DIFF 4 / 20 · DEA 12',
    placement: 'pane',
    lines: [
      {
        id: 'macd-histogram',
        label: 'MACD',
        color: '#e05a5a',
        type: 'histogram',
        calculate: (data) => calculateMacd(data).histogram,
      },
      {
        id: 'macd-diff',
        label: 'DIFF',
        color: '#475569',
        calculate: (data) => calculateMacd(data).diff,
      },
      {
        id: 'macd-dea',
        label: 'DEA',
        color: '#d99b13',
        calculate: (data) => calculateMacd(data).dea,
      },
    ],
  },
  {
    id: 'adx',
    label: 'ADX',
    description: 'EMA 20 · 阈值 20 / 15',
    placement: 'pane',
    kind: 'adx',
    lines: [],
  },
]
