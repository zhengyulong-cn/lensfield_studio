import { Button, Dialog, Flex, Text, TextField } from '@radix-ui/themes'
import { useState } from 'react'
import type { FormEvent } from 'react'

type Props = {
  initialName: string
  editing: boolean
  onClose: () => void
  onSave: (name: string) => void
}

export default function WatchlistNameDialog({ initialName, editing, onClose, onSave }: Props) {
  const [name, setName] = useState(initialName)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = name.trim()
    if (value) onSave(value)
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Content maxWidth="420px">
        <Dialog.Title>{editing ? '重命名自选列表' : '新建自选列表'}</Dialog.Title>
        <Dialog.Description className="sr-only">输入自选列表名称。</Dialog.Description>
        <form onSubmit={submit}>
          <label>
            <Text as="div" size="2" mb="2" weight="medium">
              列表名称
            </Text>
            <TextField.Root
              color="teal"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="输入列表名称"
            />
          </label>
          <Flex gap="3" mt="5" justify="end">
            <Button type="button" variant="soft" color="gray" onClick={onClose}>
              取消
            </Button>
            <Button color="teal" type="submit" disabled={!name.trim()}>
              保存
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  )
}
