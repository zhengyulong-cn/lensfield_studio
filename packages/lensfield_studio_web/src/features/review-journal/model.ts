import { uploadImages, type ImageItem, type UploadedFile } from '../../apis/uploads.ts'
import type { Trade } from '../trade-records/model.ts'
import { calcTradeDay } from '../trade-records/analysis/trade-day.ts'

export type LinkedTrade = Trade & { account_name: string; account: string }
export type Observation<T = ImageItem> = { images: T[]; description: string }
export type Journal<T = UploadedFile> = {
  day: string
  trades: LinkedTrade[]
  missed: Observation<T>[]
  restrained: Observation<T>[]
  discipline: string
  conclusion: string
}
export type Draft = Journal<ImageItem>

export function currentTradeDay() {
  return calcTradeDay(new Date().toISOString())
}

export function belongsToDay(trade: Trade, day: string) {
  return (
    calcTradeDay(trade.open_time) === day ||
    (trade.close_time !== null && calcTradeDay(trade.close_time) === day)
  )
}

export function moveDate(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export async function journalPayload(draft: Draft) {
  const { trades, missed, restrained, discipline, conclusion } = draft
  for (const item of [...missed, ...restrained]) {
    if (!item.images.length && !item.description.trim())
      throw new Error('请在空白条目中添加截图或说明，或移除该条目。')
  }
  async function upload(items: Observation[]) {
    const entries = []
    for (const { images, description } of items) {
      entries.push({ images: await uploadImages(images, 'review-journals'), description })
    }
    return entries
  }
  return {
    trade_ids: trades.map((trade) => trade.id),
    missed: await upload(missed),
    restrained: await upload(restrained),
    discipline,
    conclusion,
  }
}
