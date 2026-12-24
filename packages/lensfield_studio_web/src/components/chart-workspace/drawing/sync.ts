import type { StoredDrawing } from './context'

type Pending = { revision: string; drawings: StoredDrawing[] }
type Response = {
  type: 'load' | 'save' | 'error'
  requestId: string
  symbol?: string
  drawings?: StoredDrawing[]
  message?: string
}
type Request = { type: 'load' | 'save'; symbol: string; revision?: string }
export type DrawingSyncStatus = 'connecting' | 'loading' | 'saving' | 'saved' | 'offline' | 'error'
export type DrawingSnapshot = {
  drawings: StoredDrawing[]
  readySymbols: string[]
  status: DrawingSyncStatus
  message?: string
}

const STORAGE_KEY = 'lensfield.pending-drawings.v1'
const SAVE_DELAY = 1200

export class DrawingSync {
  private readonly notify: (snapshot: DrawingSnapshot) => void
  private socket?: WebSocket
  private stopped = false
  private reconnectTimer?: ReturnType<typeof setTimeout>
  private saveTimer?: ReturnType<typeof setTimeout>
  private requestTimer?: ReturnType<typeof setTimeout>
  private items = new Map<string, StoredDrawing[]>()
  private pending = new Map<string, Pending>()
  private requests = new Map<string, Request>()
  private wanted = new Set<string>()
  private activeSymbol = ''
  private connected = false
  private connectedOnce = false
  private error?: string
  private storageError?: string

  constructor(notify: (snapshot: DrawingSnapshot) => void) {
    this.notify = notify
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, Pending>
      for (const [symbol, pending] of Object.entries(saved)) {
        if (typeof pending.revision !== 'string' || !Array.isArray(pending.drawings)) continue
        this.pending.set(symbol, pending)
        this.items.set(symbol, pending.drawings)
      }
    } catch {
      this.storageError = '无法读取本地待保存绘图'
    }
  }

  start() {
    this.connect()
    this.publish()
  }

  stop() {
    this.stopped = true
    clearTimeout(this.reconnectTimer)
    clearTimeout(this.saveTimer)
    clearTimeout(this.requestTimer)
    this.socket?.close()
  }

  select(symbol: string) {
    this.activeSymbol = symbol
    if (symbol) this.wanted.add(symbol)
    this.flush()
    this.publish()
  }

  current() {
    return [...this.items.values()].flat()
  }

  replace(symbol: string, drawings: StoredDrawing[]) {
    if (!this.items.has(symbol)) return
    this.items.set(symbol, drawings)
    this.pending.set(symbol, { revision: crypto.randomUUID(), drawings })
    this.persist()
    clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY)
    this.publish()
  }

  private persist() {
    try {
      if (this.pending.size)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.pending)))
      else localStorage.removeItem(STORAGE_KEY)
      this.storageError = undefined
    } catch {
      this.storageError = '无法保存本地待同步绘图，请保持页面打开'
    }
  }

  private publish() {
    const loading = this.activeSymbol && !this.items.has(this.activeSymbol)
    const status: DrawingSyncStatus =
      this.error || this.storageError
        ? 'error'
        : !this.connected
          ? this.connectedOnce
            ? 'offline'
            : 'connecting'
          : loading
            ? 'loading'
            : this.pending.size || this.requests.size
              ? 'saving'
              : 'saved'
    this.notify({
      drawings: [...this.items.values()].flat(),
      readySymbols: [...this.items.keys()],
      status,
      message: this.storageError ?? this.error,
    })
  }

  private connect() {
    if (this.stopped) return
    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(`${scheme}//${location.host}/api/v1/drawings/stream`)
    this.socket = socket
    socket.onopen = () => {
      if (this.stopped) return socket.close()
      this.connected = true
      this.connectedOnce = true
      this.error = undefined
      this.flush()
      this.publish()
    }
    socket.onmessage = (event) => {
      let response: Response
      try {
        response = JSON.parse(event.data) as Response
      } catch {
        this.error = '收到无效的绘图同步消息'
        this.publish()
        return
      }
      const request = this.requests.get(response.requestId)
      if (!request) return
      this.requests.delete(response.requestId)
      if (response.type === 'error') {
        this.error = response.message ?? '绘图同步失败'
        clearTimeout(this.saveTimer)
        this.saveTimer = setTimeout(() => {
          this.error = undefined
          this.flush()
          this.publish()
        }, 3000)
      } else if (
        request.type === response.type &&
        request.symbol === response.symbol &&
        (request.type !== 'load' || Array.isArray(response.drawings))
      ) {
        if (request.type === 'load' && !this.items.has(request.symbol) && response.drawings) {
          this.items.set(request.symbol, response.drawings)
        }
        if (
          request.type === 'save' &&
          this.pending.get(request.symbol)?.revision === request.revision
        ) {
          this.pending.delete(request.symbol)
          this.persist()
        }
        this.flush()
      } else {
        this.error = '收到不匹配的绘图同步消息'
        socket.close()
      }
      if (!this.requests.size) clearTimeout(this.requestTimer)
      this.publish()
    }
    socket.onerror = () => socket.close()
    socket.onclose = (event) => {
      if (this.stopped) return
      this.connected = false
      if (event.code === 1009) this.error = '绘图数据过大，无法同步，请删除部分绘图'
      this.requests.clear()
      clearTimeout(this.requestTimer)
      this.publish()
      this.reconnectTimer = setTimeout(() => this.connect(), 3000)
    }
  }

  private flush() {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return
    for (const symbol of this.wanted) {
      if (
        !this.items.has(symbol) &&
        ![...this.requests.values()].some(
          (request) => request.type === 'load' && request.symbol === symbol,
        )
      ) {
        this.send({ type: 'load', symbol })
      }
    }
    for (const [symbol, pending] of this.pending) {
      if (
        ![...this.requests.values()].some(
          (request) => request.type === 'save' && request.symbol === symbol,
        )
      ) {
        this.send({ type: 'save', symbol, revision: pending.revision }, pending.drawings)
      }
    }
  }

  private send(request: Request, drawings?: StoredDrawing[]) {
    const requestId = crypto.randomUUID()
    this.requests.set(requestId, request)
    this.socket!.send(
      JSON.stringify({
        type: request.type,
        symbol: request.symbol,
        requestId,
        ...(drawings ? { drawings } : {}),
      }),
    )
    clearTimeout(this.requestTimer)
    this.requestTimer = setTimeout(() => this.socket?.close(), 15000)
  }
}
