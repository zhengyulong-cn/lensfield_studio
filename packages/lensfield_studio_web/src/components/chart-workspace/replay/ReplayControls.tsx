import { Button, Select } from '@radix-ui/themes'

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
      className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"
    >
      <span className="mr-1 font-medium text-slate-800">K 线回放</span>
      <Button
        type="button"
        size="1"
        variant="soft"
        color="gray"
        onClick={onPrevious}
        disabled={current <= 1}
      >
        上一根 K 线
      </Button>
      <Button type="button" size="1" variant="soft" color="gray" onClick={onNext} disabled={atEnd}>
        下一根 K 线
      </Button>
      <Button type="button" size="1" variant="soft" onClick={onToggle} disabled={atEnd}>
        {playing ? '暂停' : '播放'}
      </Button>
      <Select.Root value={String(speed)} onValueChange={(value) => onSpeedChange(Number(value))}>
        <Select.Trigger aria-label="播放速率" />
        <Select.Content>
          {[0.5, 1, 6, 12].map((value) => (
            <Select.Item key={value} value={String(value)}>
              {value}×
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
      <span aria-live="polite" className="tabular-nums">
        {atEnd ? '已到末尾 · ' : ''}
        {current} / {total}
      </span>
      <Button type="button" size="1" variant="ghost" color="gray" onClick={onClose}>
        退出回放
      </Button>
    </div>
  )
}
