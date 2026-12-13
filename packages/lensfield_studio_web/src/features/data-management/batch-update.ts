import {
  contractKey,
  contractLabel,
  contractRef,
} from '../../components/chart-workspace/watchlists.ts'
import type { ContractReference } from './contracts.ts'

export type UpdateResult = ContractReference & { error?: string }

/** The backend accepts at most 200 contracts; report failures without losing other batches. */
export async function updateInBatches(
  values: string[],
  send: (contracts: ContractReference[]) => Promise<UpdateResult[]>,
  onProgress: (done: number, total: number) => void,
): Promise<{ succeeded: number; failures: string[] }> {
  let succeeded = 0
  const failures: string[] = []
  const batchSize = 200
  for (let offset = 0; offset < values.length; offset += batchSize) {
    const batch = values.slice(offset, offset + batchSize)
    try {
      const result = await send(batch.map(contractRef))
      const returned = new Map(result.map((item) => [contractKey(item), item]))
      for (const key of batch) {
        const item = returned.get(key)
        if (!item) failures.push(`${contractLabel(key)}：未返回结果`)
        else if (item.error) failures.push(`${item.exchange}.${item.contract}：${item.error}`)
        else succeeded++
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : '请求失败'
      failures.push(...batch.map((key) => `${contractLabel(key)}：${reason}`))
    }
    onProgress(Math.min(offset + batch.length, values.length), values.length)
  }
  return { succeeded, failures }
}
