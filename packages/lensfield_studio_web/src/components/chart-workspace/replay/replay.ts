import type { KlineChartData } from '../chart'

export type ReplayState = {
  candles: KlineChartData[]
  index: number
  playing: boolean
  speed: number
}

/** Freeze the available history so live updates cannot alter a replay in progress. */
export function startReplay(candles: KlineChartData[], index: number): ReplayState {
  if (!Number.isInteger(index) || index < 0 || index >= candles.length)
    throw new RangeError('Invalid replay starting candle')
  return { candles: candles.map((candle) => ({ ...candle })), index, playing: false, speed: 1 }
}

/** Advance once; reaching the snapshot's final candle always stops playback. */
export function advanceReplay(state: ReplayState, manual = false): ReplayState {
  const index = Math.min(state.index + 1, state.candles.length - 1)
  return { ...state, index, playing: !manual && state.playing && index < state.candles.length - 1 }
}

/** Step backwards to the first available candle and pause automatic playback. */
export function rewindReplay(state: ReplayState): ReplayState {
  return { ...state, index: Math.max(0, state.index - 1), playing: false }
}
