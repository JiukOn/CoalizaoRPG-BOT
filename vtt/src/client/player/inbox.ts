import { fileUrl } from '../serverAddress.ts'

const PICTURE = '/api/map-image/'
const held = new WeakMap<WebSocket, { messages: string[], hold: (event: MessageEvent<string>) => void }>()

export function readMessage<Message>(text: string, wsUrl: string): Message {
  return JSON.parse(text, (_key, value: unknown) => (typeof value === 'string' && value.startsWith(PICTURE) ? fileUrl(value, wsUrl) : value))
}

export function holdMessages(ws: WebSocket) {
  const messages: string[] = []
  const hold = ({ data }: MessageEvent<string>) => { messages.push(data) }
  held.set(ws, { messages, hold })
  ws.addEventListener('message', hold)
}

export function releaseMessages(ws: WebSocket): string[] {
  const inbox = held.get(ws)
  if (!inbox) return []
  held.delete(ws)
  ws.removeEventListener('message', inbox.hold)
  return inbox.messages
}
