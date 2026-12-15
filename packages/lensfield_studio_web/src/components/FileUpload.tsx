import { useEffect, useRef, useState } from 'react'
import { Cross2Icon, PlusIcon } from '@radix-ui/react-icons'
import { IconButton, Spinner, Tooltip } from '@radix-ui/themes'
import { imageUrl, maxFiles, validateImages, type ImageItem } from '../apis/uploads'

function Thumbnail({ image, index }: { image: ImageItem; index: number }) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const node = ref.current
    if (!node || !(image instanceof File)) return
    const url = URL.createObjectURL(image)
    node.src = url
    return () => URL.revokeObjectURL(url)
  }, [image])
  return (
    <img
      ref={ref}
      alt={`图片 ${index + 1}`}
      src={image instanceof File ? undefined : imageUrl(image)}
      draggable={false}
      className="size-full rounded-lg border border-slate-200 bg-slate-50 object-contain"
    />
  )
}

type Props = {
  value: ImageItem[]
  onChange: (items: ImageItem[]) => void
  disabled?: boolean
  uploading?: boolean
}

export default function FileUpload({ value, onChange, disabled, uploading }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const busy = disabled || uploading
  function add(files: FileList | null) {
    if (!files?.length || busy) return
    const next = [...value, ...Array.from(files)]
    const message = validateImages(next)
    setError(message)
    if (!message) onChange(next)
  }
  return (
    <div className="space-y-2">
      <input
        type="file"
        ref={input}
        accept="image/png,image/jpeg,image/webp"
        multiple
        hidden
        disabled={busy}
        onChange={(event) => {
          add(event.target.files)
          event.target.value = ''
        }}
      />
      <div
        className={`flex flex-wrap gap-3 rounded-lg *:h-18 *:w-28 ${dragging ? 'bg-teal-50 outline-2 outline-offset-2 outline-teal-500' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          if (!busy && event.dataTransfer.types.includes('Files')) setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          add(event.dataTransfer.files)
        }}
      >
        {value.map((image, index) => (
          <div key={index} className="group relative">
            <Thumbnail image={image} index={index} />
            <span className="absolute top-1 right-1 flex rounded-full bg-white shadow-sm ring-1 ring-black/10 motion-safe:transition-opacity motion-safe:duration-150 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-within:opacity-100">
              <IconButton
                type="button"
                aria-label={`移除图片 ${index + 1}`}
                size="1"
                color="red"
                variant="ghost"
                radius="full"
                className="m-0! size-6! cursor-pointer! text-slate-700! hover:text-red-700!"
                disabled={busy}
                onClick={() => {
                  onChange(value.filter((_, i) => i !== index))
                  setError('')
                }}
              >
                <Cross2Icon />
              </IconButton>
            </span>
          </div>
        ))}
        {value.length < maxFiles && (
          <Tooltip content="点击或拖入 PNG、JPEG、WebP 图片，单张不超过 8 MB">
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 text-xs! text-slate-600 enabled:cursor-pointer enabled:hover:border-teal-500 enabled:hover:bg-teal-50 enabled:hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 motion-safe:enabled:active:scale-[0.97] motion-safe:transition-transform motion-safe:duration-150"
            >
              {uploading ? <Spinner size="2" /> : <PlusIcon width={18} height={18} />}
              <span aria-live="polite">{uploading ? '上传中' : '添加图片'}</span>
            </button>
          </Tooltip>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
