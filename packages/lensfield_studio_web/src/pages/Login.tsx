import { useState, type FormEvent } from 'react'
import { Button, IconButton, TextField } from '@radix-ui/themes'
import {
  ArrowRightIcon,
  EyeClosedIcon,
  EyeOpenIcon,
  LockClosedIcon,
  PersonIcon,
} from '@radix-ui/react-icons'
import { ApiError } from '../apis/request'
import { login } from '../features/auth/session'

export default function Login() {
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const username = String(form.get('username')).trim()
    if (!username) return setError('请输入用户名')
    setError('')
    setPending(true)
    try {
      await login(username, String(form.get('password')))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '无法连接工作台，请检查网络后重试')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-slate-50 px-4 py-8 text-slate-900">
      <section className="w-full max-w-[400px]">
        <div className="mb-6 flex items-center justify-center gap-2.5 text-base font-semibold">
          <span className="grid size-9 place-items-center rounded-lg bg-teal-700 text-lg text-white">
            L
          </span>
          透镜工作台
        </div>
        <form
          onSubmit={submit}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_8px_32px_-16px_rgba(15,23,42,0.15)] sm:p-8"
        >
          <h1 className="mb-6 text-xl font-semibold tracking-tight">登录工作台</h1>
          <fieldset disabled={pending} className="min-w-0 space-y-4">
            <label className="block space-y-2 text-sm font-medium text-slate-700">
              <span className="block">用户名</span>
              <TextField.Root
                name="username"
                autoComplete="username"
                required
                maxLength={64}
                color="teal"
                size="3"
                placeholder="输入用户名"
                autoCapitalize="none"
                spellCheck={false}
              >
                <TextField.Slot>
                  <PersonIcon width={17} height={17} />
                </TextField.Slot>
              </TextField.Root>
            </label>
            <div className="space-y-2">
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                登录密码
              </label>
              <TextField.Root
                id="login-password"
                name="password"
                type={visible ? 'text' : 'password'}
                color="teal"
                size="3"
                placeholder="输入登录密码"
                autoComplete="current-password"
                required
                maxLength={128}
              >
                <TextField.Slot>
                  <LockClosedIcon width={17} height={17} />
                </TextField.Slot>
                <TextField.Slot side="right">
                  <IconButton
                    type="button"
                    size="2"
                    variant="ghost"
                    color="gray"
                    className="cursor-pointer!"
                    aria-label={visible ? '隐藏密码' : '显示密码'}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeClosedIcon /> : <EyeOpenIcon />}
                  </IconButton>
                </TextField.Slot>
              </TextField.Root>
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <Button
            type="submit"
            size="3"
            color="teal"
            loading={pending}
            className="mt-6! w-full! cursor-pointer! motion-safe:transition-transform motion-safe:active:scale-[0.98]"
          >
            登录 <ArrowRightIcon width={17} height={17} />
          </Button>
        </form>
      </section>
    </main>
  )
}
