import dayjs, { type Dayjs } from 'dayjs'
import { tradeFromForm, type Direction, type TradeInput } from './model.ts'

const promptStartTime: Dayjs = dayjs()
  .subtract(1, 'day')
  .hour(21)
  .minute(0)
  .second(0)
  .millisecond(0)
const promptEndTime: Dayjs = dayjs().hour(15).minute(0).second(0).millisecond(0)

export const importPrompt = `你将从交易软件截图中提取交易记录，并输出为可直接导入系统的 JSON，类型为对象数组，交易时间跨度为${promptStartTime.format('YYYY-MM-DD HH:mm:ss')}至${promptEndTime.format('YYYY-MM-DD HH:mm:ss')}。
对于有平仓匹配不到开仓的不记录，而有开仓匹配不到平仓的则记录，此时平仓相关属性不显示。

contract：合约代码。
lots：手数，正整数。
direction：开仓方向，做多为 "long"，做空为 "short"。
open_time、close_time：北京时间，为+08时区，格式 "YYYY-MM-DD HH:mm:ss"。
open_price、close_price：价格，JSON 数字，最多两位小数。

输出示例：
\`\`\`
[
  {
    "contract": "jm2705",
    "direction": "short",
    "lots": "12",
    "open_time": "2026-12-21T21:11:11",
    "open_price": "1258.5",
    "close_time": "2026-08-07T14:54:00",
    "close_price": "1250.0",
  }
]
\`\`\`
`

export type ImportRow = { index: number; trade?: TradeInput; error?: string; missingFee?: boolean }

function timeValue(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new Error(`${field}必须是北京时间字符串`)
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim())
  if (!match) throw new Error(`${field}格式应为 YYYY-MM-DD HH:mm:ss`)
  const [, y, m, d, h, minute, second = '00'] = match
  const date = new Date(
    Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h), Number(minute), Number(second)),
  )
  if (
    Number(y) < 1000 ||
    date.getUTCFullYear() !== Number(y) ||
    date.getUTCMonth() !== Number(m) - 1 ||
    date.getUTCDate() !== Number(d) ||
    date.getUTCHours() !== Number(h) ||
    date.getUTCMinutes() !== Number(minute) ||
    date.getUTCSeconds() !== Number(second)
  )
    throw new Error(`${field}不是有效日期时间`)
  return `${y}-${m}-${d}T${h}:${minute}:${second}`
}

function parseRow(value: unknown, index: number): ImportRow {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('记录必须是对象')
    const row = value as Record<string, unknown>
    const allowed = [
      'contract',
      'direction',
      'lots',
      'open_time',
      'open_price',
      'close_time',
      'close_price',
      'fee',
      'profit',
      'open_reason',
      'close_reason',
      'reflection',
      'tags',
      'screenshots',
    ]
    const unknown = Object.keys(row).filter((key) => !allowed.includes(key))
    if (unknown.length) throw new Error(`不支持的字段：${unknown.join('、')}`)
    if (typeof row.contract !== 'string' || !row.contract.trim() || row.contract.trim().length > 95)
      throw new Error('合约代码不能为空且不能超过 95 个字符')
    if (row.direction !== 'long' && row.direction !== 'short')
      throw new Error('方向必须为 long 或 short')
    if (typeof row.lots !== 'number' || !Number.isInteger(row.lots))
      throw new Error('手数必须是正整数')
    for (const key of ['open_price', 'close_price', 'fee', 'profit']) {
      const amount = row[key]
      if (
        amount != null &&
        (typeof amount !== 'number' || !Number.isFinite(amount) || Math.abs(amount) >= 1e18)
      )
        throw new Error(`${key}必须是有效数字`)
    }
    const data = new FormData()
    data.set('contract', row.contract)
    data.set('lots', String(row.lots))
    data.set('open_time', timeValue(row.open_time, '开仓时间'))
    data.set('open_price', String(row.open_price ?? ''))
    if (row.close_time != null && row.close_time !== '')
      data.set('close_time', timeValue(row.close_time, '平仓时间'))
    if (row.close_price != null) data.set('close_price', String(row.close_price))
    if (row.fee != null) data.set('fee', String(row.fee))
    if (row.profit != null) data.set('profit', String(row.profit))
    for (const key of ['open_reason', 'close_reason', 'reflection']) {
      if (row[key] != null && (typeof row[key] !== 'string' || row[key].length > 10000))
        throw new Error(`${key}必须是长度不超过 10000 的字符串`)
      data.set(key, (row[key] as string | null | undefined) ?? '')
    }
    if (row.tags != null) {
      if (
        !Array.isArray(row.tags) ||
        row.tags.length > 100 ||
        row.tags.some((tag) => typeof tag !== 'string' || !tag.trim() || tag.trim().length > 100)
      )
        throw new Error('tags 必须是有效的标签字符串数组')
      const tags = row.tags.map((tag: string) => tag.trim())
      if (new Set(tags).size !== tags.length) throw new Error('标签不能重复')
      for (const tag of tags) data.append('tags', tag)
    }
    if (row.screenshots != null && (!Array.isArray(row.screenshots) || row.screenshots.length))
      throw new Error('批量导入不支持截图文件，请在新增后编辑上传')
    return {
      index,
      trade: tradeFromForm(data, row.direction as Direction),
      missingFee: row.fee == null,
    }
  } catch (error) {
    return { index, error: error instanceof Error ? error.message : '记录无效' }
  }
}

export function parseTradeImport(text: string): { rows: ImportRow[]; error?: string } {
  if (!text.trim()) return { rows: [] }
  try {
    const cleaned = text
      .trim()
      .replace(/^\x60{3}(?:json)?\s*/i, '')
      .replace(/\s*\x60{3}$/, '')
    const parsed: unknown = JSON.parse(cleaned)
    if (!Array.isArray(parsed) || !parsed.length)
      return { rows: [], error: '请输入包含至少一条记录的 JSON 数组' }
    if (parsed.length > 1000) return { rows: [], error: '一次最多导入 1000 条记录' }
    return { rows: parsed.map((item, index) => parseRow(item, index + 1)) }
  } catch {
    return { rows: [], error: 'JSON 格式不正确，请检查后重新粘贴' }
  }
}
