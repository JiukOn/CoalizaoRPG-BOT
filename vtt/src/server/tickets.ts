import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Id } from './gameState.ts'

const TICKET_MS = 10 * 60_000
const PASS_MS = 12 * 60 * 60_000
const MAX_TICKETS = 100

export type Tickets = ReturnType<typeof createTickets>

export function createTickets(readKey: () => string | null, now = Date.now) {
  const tickets = new Map<string, { heroId: string, until: number }>()

  const sign = (content: string, key: string) => createHmac('sha256', key).update(`passe\n${content}`).digest('base64url')

  const forgetOld = () => {
    for (const [ticket, { until }] of tickets) if (until <= now() || tickets.size >= MAX_TICKETS) tickets.delete(ticket)
  }

  return {
    issue(heroId: Id): string {
      forgetOld()
      const ticket = randomBytes(24).toString('base64url')
      tickets.set(ticket, { heroId: String(heroId), until: now() + TICKET_MS })
      return ticket
    },

    readTicket(ticket: string): string | null {
      const found = tickets.get(ticket)
      return found && found.until > now() ? found.heroId : null
    },

    spend(ticket: string) {
      tickets.delete(ticket)
    },

    createPass(heroId: Id): string | undefined {
      const key = readKey()
      if (!key) return undefined
      const content = Buffer.from(JSON.stringify([String(heroId), now() + PASS_MS])).toString('base64url')
      return `${content}.${sign(content, key)}`
    },

    readPass(pass: string): string | null {
      const key = readKey()
      const [content = '', signature = ''] = pass.split('.')
      if (!key) return null
      const expected = Buffer.from(sign(content, key))
      const received = Buffer.from(signature)
      if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null
      const [heroId, until] = JSON.parse(Buffer.from(content, 'base64url').toString('utf8')) as [string, number]
      return until > now() ? heroId : null
    },
  }
}
