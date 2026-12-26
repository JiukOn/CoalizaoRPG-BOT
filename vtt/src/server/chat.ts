import type { Client, Room } from './room.ts'

interface ChatText {
  text: string
  target?: string | null
  isWhisper?: boolean
  timestamp?: string
}

const MASTER = 'Mestre'

export function relayChat(room: Room, author: Client, sender: string, { text, target, isWhisper = false, timestamp = new Date().toISOString() }: ChatText) {
  const message = { type: 'chat_message', sender, text, target: target ?? undefined, isWhisper, timestamp }
  if (!isWhisper || !target) {
    room.toHost(message)
    room.toPlayers(message)
    return
  }
  const readers = target === MASTER ? room.hosts() : room.players().filter(({ playerName }) => playerName === target)
  for (const client of new Set([...readers, author])) room.send(client, message)
}
