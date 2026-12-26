import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Id } from './gameState.ts'

const TICKET_MS = 10 * 60_000
const PASS_MS = 12 * 60 * 60_000
const MAX_TICKETS = 100

export interface Invitation {
  heroId: string
  account?: string
}

export type Tickets = ReturnType<typeof createTickets>

export function createTickets(readKey: () => string | null, now = Date.now) {
  const tickets = new Map<string, Invitation & { until: number }>()

  const sign = (content: string, key: string) => createHmac('sha256', key).update(`passe\n${content}`).digest('base64url')

  const forgetOld = () => {
    for (const [ticket, { until }] of tickets) if (until <= now() || tickets.size >= MAX_TICKETS) tickets.delete(ticket)
  }

  return {
    issue(heroId: Id, account?: string): string {
      forgetOld()
      const ticket = randomBytes(24).toString('base64url')
      tickets.set(ticket, { heroId: String(heroId), account, until: now() + TICKET_MS })
      return ticket
    },

    readTicket(ticket: string): Invitation | null {
      const found = tickets.get(ticket)
      return found && found.until > now() ? { heroId: found.heroId, account: found.account } : null
    },

    spend(ticket: string) {
      tickets.delete(ticket)
    },

    createPass({ heroId, account }: Invitation): string | undefined {
      const key = readKey()
      if (!key) return undefined
      const content = Buffer.from(JSON.stringify([heroId, now() + PASS_MS, account])).toString('base64url')
      return `${content}.${sign(content, key)}`
    },

    readPass(pass: string): Invitation | null {
      const key = readKey()
      const [content = '', signature = ''] = pass.split('.')
      if (!key) return null
      const expected = Buffer.from(sign(content, key))
      const received = Buffer.from(signature)
      if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null
      const [heroId, until, account] = JSON.parse(Buffer.from(content, 'base64url').toString('utf8')) as [string, number, string?]
      return until > now() ? { heroId, account: account ?? undefined } : null
    },
  }
}
