import type { BotAnswer } from '../../protocol/discord.ts'
import type { RollCard } from '../../protocol/playerActions.ts'

export type LogEntry = { id: string, time: string } & (
  | { kind: 'event', text: string }
  | { kind: 'roll', roll: RollCard }
  | { kind: 'bot', answer: BotAnswer }
  | { kind: 'chat', text: string, sender: string, target?: string, isWhisper?: boolean }
)

const WHISPER = /^\/(?:w|whisper)\s+(.+)$/i

export function parseWhisper(text: string, names: string[]): { target: string, text: string } | null {
  const rest = WHISPER.exec(text.trim())?.[1]
  if (!rest) return null
  const known = names
    .filter(name => rest.toLowerCase().startsWith(`${name.toLowerCase()} `))
    .sort((a, b) => b.length - a.length)[0]
  const target = known ?? rest.split(/\s/, 1)[0]!
  const message = rest.slice(target.length).trim()
  return message ? { target, text: message } : null
}
