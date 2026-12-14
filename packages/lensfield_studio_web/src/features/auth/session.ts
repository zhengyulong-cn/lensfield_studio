import { QueryClient, queryOptions } from '@tanstack/react-query'
import { ApiError, request, saveJson, setCsrfToken } from '../../apis/request'

export type Identity = {
  username: string | null
  csrf_token: string | null
  auth_enabled: boolean
}

// Keep the auth query independent of the business cache, which is discarded on logout.
export const sessions = new QueryClient()
export const currentSession = queryOptions({
  queryKey: ['auth', 'me'],
  retry: false,
  networkMode: 'always',
  staleTime: 0,
  refetchInterval: 60_000,
  queryFn: async ({ signal }): Promise<Identity | null> => {
    try {
      const user = await request<Identity>('/auth/me', { signal })
      if (!signal.aborted) setCsrfToken(user.csrf_token)
      return user
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        if (!signal.aborted) setCsrfToken(null)
        return null
      }
      throw error
    }
  },
})

export function checkSession() {
  return sessions.invalidateQueries({ queryKey: currentSession.queryKey }, { cancelRefetch: false })
}

export async function canReconnect() {
  // Multiple charts and watchlists may lose their sockets together. Share the HTTP check.
  const session = await sessions
    .fetchQuery(currentSession)
    .catch((error: unknown) =>
      error instanceof TypeError ? sessions.getQueryData(currentSession.queryKey) : null,
    )
  return Boolean(session)
}

async function publish(user: Identity | null) {
  await sessions.cancelQueries({ queryKey: currentSession.queryKey })
  setCsrfToken(user?.csrf_token ?? null)
  sessions.setQueryData(currentSession.queryKey, user)
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('lensfield-auth')
    channel.postMessage('changed')
    channel.close()
  }
}

export async function login(username: string, password: string) {
  const user = await saveJson<Identity>('/auth/login', 'POST', { username, password })
  await publish(user)
}

export async function logout() {
  try {
    await request<void>('/auth/logout', { method: 'POST' })
  } catch (error) {
    if (error instanceof ApiError && error.code === 'csrf_invalid') await checkSession()
    throw error
  }
  await publish(null)
}
