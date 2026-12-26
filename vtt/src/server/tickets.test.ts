import { expect, it } from 'vitest'
import { createTickets } from './tickets.ts'

const HOUR = 60 * 60_000

it('o bilhete vence, e quem o gastou não entra de novo', () => {
  let now = 0
  const tickets = createTickets(() => 'chave', () => now)
  const ticket = tickets.issue('ana', 'conta')
  expect(tickets.readTicket(ticket)).toEqual({ heroId: 'ana', account: 'conta' })
  tickets.spend(ticket)
  expect(tickets.readTicket(ticket)).toBeNull()
  const late = tickets.issue('ana')
  now = HOUR
  expect(tickets.readTicket(late)).toBeNull()
})

it('o passe só vale com a chave da ligação e por tempo limitado', () => {
  let now = 0
  let key: string | null = 'chave'
  const tickets = createTickets(() => key, () => now)
  const pass = tickets.createPass({ heroId: 'ana', account: 'conta' })!
  expect(tickets.readPass(pass)).toEqual({ heroId: 'ana', account: 'conta' })
  const [, signature] = pass.split('.')
  expect(tickets.readPass(`${Buffer.from('["boss",99999999999999]').toString('base64url')}.${signature}`)).toBeNull()
  expect(tickets.readPass('lixo')).toBeNull()
  now = 13 * HOUR
  expect(tickets.readPass(pass)).toBeNull()
  now = 0
  key = 'outra'
  expect(tickets.readPass(pass)).toBeNull()
  key = null
  expect(tickets.createPass({ heroId: 'ana' })).toBeUndefined()
})
