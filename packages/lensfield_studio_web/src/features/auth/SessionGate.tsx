import { useEffect, useState, type ReactNode } from 'react'
import { Button, Spinner } from '@radix-ui/themes'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { Navigate, useLocation } from 'react-router'
import { ApiError } from '../../apis/request'
import Login from '../../pages/Login'
import { checkSession, currentSession, sessions } from './session'

function Workspace({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: (count, error) =>
              count < 1 && !(error instanceof ApiError && [401, 403].includes(error.status)),
          },
        },
      }),
  )
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

export default function SessionGate({ children }: { children: ReactNode }) {
  const location = useLocation()
  const session = useQuery(currentSession, sessions)
  useEffect(() => {
    const refresh = () => void checkSession()
    const channel =
      typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('lensfield-auth')
    if (channel) channel.onmessage = refresh
    window.addEventListener('lensfield:check-session', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      channel?.close()
      window.removeEventListener('lensfield:check-session', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  // A brief network change should not discard an open form or the chart layout.
  const offline = session.isError && session.error instanceof TypeError && session.data
  if (session.isPending || (session.isError && !offline))
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-slate-50 text-sm text-slate-600">
        {session.isError ? (
          <>
            <p role="alert">
              {session.error instanceof ApiError ? session.error.message : '暂时无法连接工作台'}
            </p>
            <Button color="teal" variant="soft" onClick={() => void session.refetch()}>
              重新连接
            </Button>
          </>
        ) : (
          <>
            <Spinner size="3" />
            正在检查登录状态…
          </>
        )}
      </main>
    )

  const isLogin = location.pathname === '/login'
  if (!session.data) {
    return isLogin ? (
      <Login />
    ) : (
      <Navigate to="/login" replace state={{ from: location.pathname }} />
    )
  }
  if (isLogin) {
    const from = location.state?.from
    return (
      <Navigate
        to={
          ['/', '/charts', '/trade-records', '/review-journal', '/data'].includes(from)
            ? from
            : '/charts'
        }
        replace
      />
    )
  }
  return <Workspace>{children}</Workspace>
}
