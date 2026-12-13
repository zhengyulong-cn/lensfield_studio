import { request } from './request.ts'

export type ImageItem = string | File
export const imageUrl = (id: string) => `/api/v1/uploads/${encodeURIComponent(id)}`
export const maxFiles = 12
const mb = 1024 * 1024

export function validateImages(items: ImageItem[]) {
  if (items.length > maxFiles) return `最多可添加 ${maxFiles} 张图片`
  const files = items.filter((item) => typeof item !== 'string')
  if (files.some((file) => !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)))
    return '请选择 PNG、JPEG 或 WebP 图片'
  if (files.some((file) => file.size > 8 * mb)) return '单张图片不能超过 8 MB'
  if (files.reduce((sum, file) => sum + file.size, 0) > 32 * mb)
    return '本次上传的图片总大小不能超过 32 MB'
  return ''
}

export async function uploadFiles(items: ImageItem[]): Promise<string[]> {
  const error = validateImages(items)
  if (error) throw new Error(error)
  const files = items.filter((item) => typeof item !== 'string')
  if (!files.length) return items as string[]
  const data = new FormData()
  for (const file of files) data.append('files', file)
  const result = await request<{ id: string; name: string }[]>('/uploads', {
    method: 'POST',
    body: data,
  })
  if (result.length !== files.length) throw new Error('图片上传不完整，请重试')
  let index = 0
  return items.map((item) => (typeof item === 'string' ? item : result[index++].id))
}
