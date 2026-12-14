import { useState } from 'react'
import { Button, DropdownMenu, AlertDialog } from '@radix-ui/themes'
import { ChevronDownIcon, ExitIcon, PersonIcon } from '@radix-ui/react-icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { currentSession, logout, sessions } from './session'

export default function UserMenu() {
  const { data } = useQuery({ ...currentSession, enabled: false }, sessions)
  const client = useQueryClient()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!data?.auth_enabled) return null

  async function signOut() {
    setPending(true)
    try {
      await logout()
      client.clear()
    } catch {
      setFailed(true)
      setPending(false)
    }
  }

  return (
    <div className="ml-auto flex shrink-0 items-center">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <Button
            aria-label="用户菜单"
            color="gray"
            variant="ghost"
            loading={pending}
            className="mx-0! cursor-pointer!"
          >
            <PersonIcon />
            <span className="hidden max-w-44 truncate sm:block">{data.username}</span>
            <ChevronDownIcon className="hidden sm:block" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" color="teal">
          <DropdownMenu.Label className="max-w-48 truncate">{data.username}</DropdownMenu.Label>
          <DropdownMenu.Item onSelect={() => void signOut()}>
            <ExitIcon />
            退出登录
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
      <AlertDialog.Root open={failed} onOpenChange={setFailed}>
        <AlertDialog.Content maxWidth="380px">
          <AlertDialog.Title size="4">退出尚未确认</AlertDialog.Title>
          <AlertDialog.Description size="2">
            服务端会话可能仍然有效，请检查网络后重试。
          </AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-3">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray" disabled={pending}>
                取消
              </Button>
            </AlertDialog.Cancel>
            <Button color="teal" loading={pending} onClick={() => void signOut()}>
              重试退出
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </div>
  )
}
