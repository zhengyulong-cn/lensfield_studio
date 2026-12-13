import {
  ExitIcon,
  PauseIcon,
  PlayIcon,
  TrackNextIcon,
  TrackPreviousIcon,
} from '@radix-ui/react-icons'
import { interactive, toolButton } from '../controls'
import { Select } from '@radix-ui/themes'

type Props = {
  playing: boolean
  speed: number
  current: number
  total: number
  onToggle: () => void
  onNext: () => void
  onPrevious: () => void
  onSpeedChange: (speed: number) => void
  onClose: () => void
}

export default function ReplayControls({
  playing,
  speed,
  current,
  total,
  onToggle,
  onNext,
  onPrevious,
  onSpeedChange,
  onClose,
}: Props) {
  const atEnd = current >= total
  return (
    <div
      role="toolbar"
      aria-label="K 线回放控制"
      className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600"
    >
      <span className="mr-2 hidden font-medium text-slate-800 lg:inline">K 线回放</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={toolButton}
          aria-label="上一根 K 线"
          title="上一根 K 线"
          onClick={onPrevious}
          disabled={current <= 1}
        >
          <TrackPreviousIcon />
          <span className="hidden sm:inline">上一根</span>
        </button>
        <button
          type="button"
          className={`${interactive} inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-teal-700 px-3 text-[13px]! font-medium! text-white enabled:hover:bg-teal-800`}
          onClick={onToggle}
          disabled={atEnd}
        >
          {playing ? (
            <>
              <PauseIcon />
              暂停
            </>
          ) : (
            <>
              <PlayIcon />
              播放
            </>
          )}
        </button>
        <button
          type="button"
          className={toolButton}
          aria-label="下一根 K 线"
          title="下一根 K 线"
          onClick={onNext}
          disabled={atEnd}
        >
          <span className="hidden sm:inline">下一根</span>
          <TrackNextIcon />
        </button>
      </div>
      <Select.Root value={String(speed)} onValueChange={(value) => onSpeedChange(Number(value))}>
        <Select.Trigger aria-label="播放速率" className="min-w-16! cursor-pointer! tabular-nums" />
        <Select.Content color="teal">
          {[0.5, 1, 6, 12].map((value) => (
            <Select.Item key={value} value={String(value)}>
              {value}×
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
      <span aria-live="polite" className="min-w-20 text-center tabular-nums">
        {atEnd ? '已到末尾 · ' : ''}
        <strong className="font-medium text-teal-800">{current}</strong> / {total}
      </span>
      <button type="button" className={toolButton} onClick={onClose}>
        <ExitIcon />
        退出回放
      </button>
    </div>
  )
}
