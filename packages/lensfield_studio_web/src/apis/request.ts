export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/v1${path}`, options)
  if (response.status === 204) return undefined as T
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = body?.details?.[0]?.message
    const message = detail ?? body?.message ?? body?.detail
    throw new Error(
      typeof message === 'string'
        ? message.replace(/^Value error, /, '')
        : `请求失败（${response.status}）`,
    )
  }
  if (body === null) throw new Error('服务返回了无效数据，请重试')
  return body as T
}

export function saveJson<T>(path: string, method: 'POST' | 'PUT', data: unknown) {
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
}
