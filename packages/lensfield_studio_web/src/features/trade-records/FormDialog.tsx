import type { ReactNode, FormEvent, ClipboardEventHandler } from 'react'
import { Button, Dialog, IconButton } from '@radix-ui/themes'
import { Cross2Icon } from '@radix-ui/react-icons'

export const press =
  'enabled:cursor-pointer! motion-safe:enabled:not-focus-visible:active:scale-[0.97] motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)]'
export const label = 'flex min-w-0 flex-col gap-1.5 text-[13px] font-medium text-slate-700'

type Props = {
  title: string
  description: string
  wide?: boolean
  children: ReactNode
  error: Error | null
  pending: boolean
  submitDisabled?: boolean
  onPaste?: ClipboardEventHandler<HTMLFormElement>
  onClose: () => void
  onSubmit: (data: FormData) => void
}

export default function FormDialog({
  title,
  description,
  wide,
  children,
  error,
  pending,
  submitDisabled = false,
  onPaste,
  onClose,
  onSubmit,
}: Props) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pending && !submitDisabled) onSubmit(new FormData(event.currentTarget))
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <Dialog.Content
        maxWidth={wide ? '800px' : '424px'}
        className="overflow-hidden! p-0!"
        onOpenAutoFocus={(event) => {
          const input = (event.target as HTMLElement).querySelector('input')
          if (input) {
            event.preventDefault()
            input.focus({ preventScroll: true })
          }
        }}
      >
        <form
          onSubmit={submit}
          onPaste={onPaste}
          className="flex max-h-[min(90dvh,calc(100dvh-4rem))] flex-col bg-white"
        >
          <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3">
            <div className="min-w-0">
              <Dialog.Title size="4" mb="1">
                {title}
              </Dialog.Title>
              <Dialog.Description size="1" className="truncate text-slate-500">
                {description}
              </Dialog.Description>
            </div>
            <IconButton
              type="button"
              disabled={pending}
              color="gray"
              variant="ghost"
              aria-label="关闭"
              onClick={onClose}
              className={press}
            >
              <Cross2Icon width={18} height={18} />
            </IconButton>
          </header>
          <div className="min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
            <fieldset disabled={pending} className="min-w-0 space-y-3 px-5 py-3">
              {children}
            </fieldset>
          </div>
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-slate-200 bg-slate-50/60 px-5 py-2">
            {error && (
              <p role="alert" className="mr-auto min-w-36 flex-1 text-xs text-red-700">
                {error.message}
              </p>
            )}
            <Button
              type="button"
              variant="surface"
              color="gray"
              disabled={pending}
              onClick={onClose}
              className={press}
            >
              取消
            </Button>
            <Button
              type="submit"
              color="teal"
              loading={pending}
              disabled={submitDisabled}
              className={press}
            >
              保存
            </Button>
          </footer>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  )
}
