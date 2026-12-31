let csrfToken: string | null = null

export function setCsrfToken(token: string | null) {
  csrfToken = token
}

export class ApiError extends Error {
  status: number
  code: string

  constructor(message: string, status: number, code: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function fetchResponse(path: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers)
  const token = csrfToken
  if (token && !['GET', 'HEAD', 'OPTIONS'].includes(options.method?.toUpperCase() ?? 'GET')) {
    headers.set('X-CSRF-Token', token)
  }
  const response = await fetch(`/api/v1${path}`, {
    ...options,
    credentials: 'same-origin',
    headers,
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const detail = body?.details?.[0]?.message
    const message = detail ?? body?.message ?? body?.detail
    if (
      typeof window !== 'undefined' &&
      token === csrfToken &&
      !path.startsWith('/auth/') &&
      (response.status === 401 || body?.code === 'csrf_invalid')
    ) {
      window.dispatchEvent(new Event('lensfield:check-session'))
    }
    throw new ApiError(
      typeof message === 'string'
        ? message.replace(/^Value error, /, '')
        : `请求失败（${response.status}）`,
      response.status,
      body?.code ?? 'request_failed',
    )
  }
  return response
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetchResponse(path, options)
  if (response.status === 204) return undefined as T
  const body = await response.json().catch(() => null)
  if (body === null) throw new Error('服务返回了无效数据，请重试')
  return body as T
}

export async function requestBlob(path: string, options: RequestInit = {}): Promise<Blob> {
  const response = await fetchResponse(path, options)
  return response.blob()
}

export function saveJson<T>(path: string, method: 'POST' | 'PUT' | 'PATCH', data: unknown) {
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
}
