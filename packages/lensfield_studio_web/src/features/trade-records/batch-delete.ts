import { request } from '../../apis/request.ts'

export async function deleteTrades(accountId: number, ids: number[]) {
  const deleted: number[] = []
  const failed: { id: number; message: string }[] = []
  let index = 0
  async function worker() {
    while (index < ids.length) {
      const id = ids[index++]
      try {
        await request<void>(`/accounts/${accountId}/trade-records/${id}`, { method: 'DELETE' })
        deleted.push(id)
      } catch (error) {
        failed.push({ id, message: error instanceof Error ? error.message : '请求失败' })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(ids.length, 5) }, () => worker()))
  return { deleted, failed }
}
