import { TextField } from '@radix-ui/themes'
import { useMutation } from '@tanstack/react-query'
import { saveJson } from '../../apis/request'
import FormDialog, { label } from './FormDialog'
import type { Account } from './model'

type Props = {
  account?: Account
  onClose: () => void
  onSaved: (account: Account) => Promise<void>
}

export default function AccountDialog({ account, onClose, onSaved }: Props) {
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const name = String(form.get('name')).trim()
      const number = String(form.get('account')).trim()
      const password = String(form.get('password'))
      if (!name || !number) throw new Error('请填写账户名称和交易账号')
      return saveJson<Account>(
        account ? `/accounts/${account.id}` : '/accounts',
        account ? 'PUT' : 'POST',
        { name, account: number, password: password || undefined },
      )
    },
    onSuccess: onSaved,
  })
  return (
    <FormDialog
      title={account ? '编辑交易账户' : '新增交易账户'}
      description="账户密码加密保存，保存后不再显示。"
      onClose={onClose}
      onSubmit={save.mutate}
      pending={save.isPending}
      error={save.error}
    >
      <label className={label}>
        账户名称
        <TextField.Root
          name="name"
          color="teal"
          maxLength={100}
          required
          placeholder="例如 主账户"
          defaultValue={account?.name}
        />
      </label>
      <label className={label}>
        交易账号
        <TextField.Root
          name="account"
          color="teal"
          autoComplete="off"
          maxLength={128}
          required
          placeholder="输入交易账号"
          defaultValue={account?.account}
        />
      </label>
      <label className={label}>
        账户密码
        <TextField.Root
          name="password"
          type="password"
          color="teal"
          autoComplete="new-password"
          maxLength={256}
          required={!account}
          placeholder={account ? '留空保留原密码' : '输入账户密码'}
        />
      </label>
    </FormDialog>
  )
}
