import { request } from './request.ts'

export type UploadedFile = { prefix: string; id: string; name: string; size: number }
export type ImageItem = UploadedFile | File
export const imageUrl = (file: UploadedFile) =>
  `/api/v1/uploads/${encodeURIComponent(file.prefix)}/${encodeURIComponent(file.id)}`
export const maxFiles = 12
const mb = 1024 * 1024

export function clipboardImages(items: DataTransferItemList): File[] {
  return Array.from(items)
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null)
    .map((file) => {
      const extensions: Record<string, string> = {
        'image/png': '.png',
        'image/jpeg': '.jpg',
        'image/webp': '.webp',
      }
      const extension = extensions[file.type]
      const name = file.name.toLowerCase()
      if (
        !extension ||
        name.endsWith(extension) ||
        (file.type === 'image/jpeg' && name.endsWith('.jpeg'))
      )
        return file
      return new File([file], `粘贴图片${extension}`, {
        type: file.type,
        lastModified: file.lastModified,
      })
    })
}

export function validateImages(items: ImageItem[]) {
  if (items.length > maxFiles) return `最多可添加 ${maxFiles} 张图片`
  const files = items.filter((item): item is File => item instanceof File)
  if (files.some((file) => !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)))
    return '请选择 PNG、JPEG 或 WebP 图片'
  if (files.some((file) => file.size > 8 * mb)) return '单张图片不能超过 8 MB'
  if (files.reduce((sum, file) => sum + file.size, 0) > 32 * mb)
    return '本次上传的图片总大小不能超过 32 MB'
  return ''
}

export async function uploadFiles(files: File[], prefix: string): Promise<UploadedFile[]> {
  if (!files.length) return []
  const data = new FormData()
  data.append('prefix', prefix)
  for (const file of files) data.append('files', file)
  const result = await request<UploadedFile[]>('/uploads', { method: 'POST', body: data })
  if (result.length !== files.length) throw new Error('文件上传不完整，请重试')
  return result
}

export async function uploadImages(items: ImageItem[], prefix: string): Promise<UploadedFile[]> {
  const error = validateImages(items)
  if (error) throw new Error(error)
  const files = items.filter((item): item is File => item instanceof File)
  if (!files.length) return items as UploadedFile[]
  const result = await uploadFiles(files, prefix)
  let index = 0
  return items.map((item) => (item instanceof File ? result[index++] : item))
}
