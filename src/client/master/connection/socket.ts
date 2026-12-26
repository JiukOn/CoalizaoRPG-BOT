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
const LAST_RETRY_MS = 30_000
const RETRY_GROWTH = 1.5
const PING_MS = 25_000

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
  let ping: ReturnType<typeof setInterval> | undefined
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
    socket.onopen = () => {
      delay = FIRST_RETRY_MS
      ping = setInterval(() => send('ping'), PING_MS)
      onStatus('open')
    }
    socket.onmessage = ({ data }) => {
      const message = parse(data)
      if (message && message.type !== 'pong') onMessage(message)
    }
    socket.onclose = () => {
      clearInterval(ping)
      onStatus('failed')
      retry = setTimeout(open, delay)
      delay = Math.min(delay * RETRY_GROWTH, LAST_RETRY_MS)
    }
  }

  open()

  return {
    send,
    close: () => {
      if (isOver) return
      isOver = true
      clearTimeout(retry)
      clearInterval(ping)
      if (!socket) return
      const last = socket
      last.onmessage = last.onclose = null
      last.onopen = () => last.close()
      if (last.readyState === WebSocket.OPEN) last.close()
      socket = null
    },
  }
}
