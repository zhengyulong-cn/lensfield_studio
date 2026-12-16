import { Tooltip } from '@radix-ui/themes'
import type { ComponentProps } from 'react'

export const interactive =
  'enabled:cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-600 motion-safe:enabled:not-focus-visible:active:scale-[0.97] motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)]'

export const toolButton = `${interactive} inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-[13px]! font-medium! text-slate-700 enabled:hover:bg-slate-100 aria-expanded:bg-teal-50 aria-expanded:text-teal-800`

export const toolbarButton = `${interactive} inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-xs! font-medium! text-slate-700 enabled:hover:bg-slate-100 aria-expanded:bg-teal-50 aria-expanded:text-teal-800 [&_svg]:size-3.5`

type IconActionProps = ComponentProps<'button'> & { label: string; danger?: boolean }

export function IconAction({ label, danger, children, ...props }: IconActionProps) {
  return (
    <Tooltip content={label} delayDuration={350}>
      <button
        type="button"
        aria-label={label}
        {...props}
        className={`${interactive} inline-flex size-7 shrink-0 items-center justify-center rounded-md text-slate-500 ${danger ? 'enabled:hover:bg-red-50 enabled:hover:text-red-700' : 'enabled:hover:bg-slate-100 enabled:hover:text-slate-900'}`}
      >
        {children}
      </button>
    </Tooltip>
  )
}
