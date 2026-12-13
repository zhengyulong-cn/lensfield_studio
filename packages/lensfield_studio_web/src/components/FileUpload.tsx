import { useEffect, useRef, useState } from 'react'
import { Cross2Icon, UploadIcon } from '@radix-ui/react-icons'
import { IconButton } from '@radix-ui/themes'
import { imageUrl, maxFiles, validateImages, type ImageItem } from '../apis/uploads'

function Thumbnail({ image, index }: { image: ImageItem; index: number }) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const node = ref.current
    if (!node || typeof image === 'string') return
    const url = URL.createObjectURL(image)
    node.src = url
    return () => URL.revokeObjectURL(url)
  }, [image])
  return (
    <img
      ref={ref}
      alt={`图片 ${index + 1}`}
      src={typeof image === 'string' ? imageUrl(image) : undefined}
      className="h-16 w-24 rounded-md border border-slate-200 bg-slate-50 object-contain"
    />
  )
}

type Props = { value: ImageItem[]; onChange: (items: ImageItem[]) => void; disabled?: boolean }

export default function FileUpload({ value, onChange, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  function add(files: FileList | null) {
    if (!files?.length || disabled) return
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
        disabled={disabled}
        onChange={(event) => {
          add(event.target.files)
          event.target.value = ''
        }}
      />
      <button
        type="button"
        disabled={disabled || value.length >= maxFiles}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          add(e.dataTransfer.files)
        }}
        onPaste={(e) => add(e.clipboardData.files)}
        className={`flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-lg border border-dashed px-3 py-3 text-[13px]! text-teal-800 enabled:cursor-pointer enabled:hover:border-teal-500 enabled:hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-600 disabled:opacity-60 ${dragging ? 'border-teal-600 bg-teal-50' : 'border-slate-300 bg-slate-50/70'}`}
      >
        <UploadIcon />
        点击或拖入图片
        <span className="text-xs text-slate-500">
          PNG、JPEG、WebP · 单张 8 MB 内 · {value.length}/{maxFiles}
        </span>
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-3 pt-1">
          {value.map((image, index) => (
            <div key={index} className="relative">
              <Thumbnail image={image} index={index} />
              <IconButton
                type="button"
                aria-label={`移除图片 ${index + 1}`}
                size="1"
                color="gray"
                highContrast
                radius="full"
                className="absolute! -top-1.5 -right-1.5 cursor-pointer!"
                disabled={disabled}
                onClick={() => {
                  onChange(value.filter((_, i) => i !== index))
                  setError('')
                }}
              >
                <Cross2Icon />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
