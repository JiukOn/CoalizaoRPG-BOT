import { watchLiveness } from '../../liveness.ts'

export type SocketStatus = 'closed' | 'connecting' | 'open' | 'failed'

export interface ServerMessage {
  type: string
  [key: string]: unknown
}

interface Listeners {
  onStatus: (status: SocketStatus) => void
  onMessage: (message: ServerMessage) => void
}

export interface Connection {
  send: (type: string, content?: object) => boolean
  close: () => void
}

const FIRST_RETRY_MS = 2000
const LAST_RETRY_MS = 10_000
const RETRY_GROWTH = 1.5

function parse(text: unknown): ServerMessage | null {
  try {
    const message: unknown = JSON.parse(String(text))
    return message && typeof message === 'object' && 'type' in message ? message as ServerMessage : null
  } catch {
    return null
  }
}

export function connect(url: string, { onStatus, onMessage }: Listeners): Connection {
  let socket: WebSocket | null = null
  let retry: ReturnType<typeof setTimeout> | undefined
  let stopWatching = () => {}
  let delay = FIRST_RETRY_MS
  let isOver = false

  const send = (type: string, content?: object) => {
    if (socket?.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify({ type, ...content }))
    return true
  }

  const open = () => {
    onStatus('connecting')
    try {
      socket = new WebSocket(url)
    } catch {
      onStatus('failed')
      return
    }
    const current = socket
    const drop = () => {
      stopWatching()
      current.onmessage = current.onclose = null
      current.close()
      onStatus('failed')
      retry = setTimeout(open, delay)
      delay = Math.min(delay * RETRY_GROWTH, LAST_RETRY_MS)
    }
    socket.onopen = () => {
      delay = FIRST_RETRY_MS
      stopWatching = watchLiveness(current, drop)
      onStatus('open')
    }
    socket.onmessage = ({ data }) => {
      const message = parse(data)
      if (message && message.type !== 'pong') onMessage(message)
    }
    socket.onclose = drop
  }

  open()

  return {
    send,
    close: () => {
      if (isOver) return
      isOver = true
      clearTimeout(retry)
      stopWatching()
      if (!socket) return
      const last = socket
      last.onmessage = last.onclose = null
      last.onopen = () => last.close()
      if (last.readyState === WebSocket.OPEN) last.close()
      socket = null
    },
  }
}
