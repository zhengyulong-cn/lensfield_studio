import { TextField, Tooltip } from '@radix-ui/themes'
import { QuestionMarkCircledIcon } from '@radix-ui/react-icons'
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
      const capital = String(form.get('capital') ?? '').trim()
      const ratio = String(form.get('volatility_ratio') ?? '').trim()
      if (!name) throw new Error('请填写账户名称')
      return saveJson<Account>(
        account ? `/accounts/${account.id}` : '/accounts',
        account ? 'PUT' : 'POST',
        {
          name,
          capital: capital ? Number(capital) : null,
          volatility_ratio: ratio ? Number(ratio) : null,
        },
      )
    },
    onSuccess: onSaved,
  })
  return (
    <FormDialog
      title={account ? '编辑交易账户' : '新增交易账户'}
      description="填写账户名称和资金配置。"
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
        账户初始资金
        <TextField.Root
          name="capital"
          type="number"
          inputMode="decimal"
          color="teal"
          min="0.01"
          max="9999999999999999"
          step="0.01"
          placeholder="输入账户初始资金"
          defaultValue={account?.capital ?? ''}
        >
          <TextField.Slot side="right">元</TextField.Slot>
        </TextField.Root>
      </label>
      <label className={label}>
        <span className="flex items-center gap-1">
          1%波动仓位
          <Tooltip content="单个品种价格波动 1% 时，对应账户初始资金的盈亏比例。">
            <span tabIndex={0} aria-label="单品种价格波动 1% 时对应账户初始资金的盈亏比例">
              <QuestionMarkCircledIcon />
            </span>
          </Tooltip>
        </span>
        <TextField.Root
          name="volatility_ratio"
          type="number"
          inputMode="decimal"
          color="teal"
          min="0.01"
          max="99999999.99"
          step="0.01"
          placeholder="例如 1"
          defaultValue={account?.volatility_ratio ?? ''}
        >
          <TextField.Slot side="right">%</TextField.Slot>
        </TextField.Root>
      </label>
    </FormDialog>
  )
}
