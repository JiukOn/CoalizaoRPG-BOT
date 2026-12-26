import { socketUrl, type ServerAddress } from '../serverAddress.ts'
import { holdMessages, readMessage } from './inbox.ts'
import type { PlayerSession, TableSnapshot } from './session.ts'

export interface TableAddress {
  host: string
  port: string
  isOnline: boolean
  online: string
}

export interface HeroChoice {
  id: string | number
  name: string
  level?: number
  hasPassword?: boolean
}

export interface Invite {
  code: string
  name: string
  server: string
  ticket: string
}

interface Welcome extends TableSnapshot {
  type: 'welcome'
  playerName?: string
  pass?: string
  playerId: string
  characterId?: string | number | null
  resumeToken?: string
}

type Answer =
  | Welcome
  | { type: 'character_list', characters?: (HeroChoice | string)[] }
  | { type: 'error', message?: string }

export const CODE_LENGTH = 6
const WAIT_MS = 8000
const TICKET_NAME = 'Discord'
const PASS_KEY = 'vtp_discordPass'

function readPass(ticket: string): string | undefined {
  const [owner, pass] = (sessionStorage.getItem(PASS_KEY) ?? '').split(' ')
  return owner === ticket ? pass : undefined
}

const keepPass = (ticket: string, pass: string) => sessionStorage.setItem(PASS_KEY, `${ticket} ${pass}`)

export const cleanCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)

export function readInvite({ search, hash }: Pick<Location, 'search' | 'hash'>): Invite {
  const params = new URLSearchParams(search || hash.split('?')[1] || '')
  return {
    code: cleanCode(params.get('code') ?? params.get('room') ?? ''),
    name: params.get('name') ?? '',
    server: params.get('server') ?? '',
    ticket: /(?:^#|&)entrada=([\w-]+)/.exec(hash)?.[1] ?? '',
  }
}

function readUrl(address: string): URL | null {
  try {
    return new URL(address.includes('://') ? address : `wss://${address}`)
  } catch {
    return null
  }
}

export function getTableUrl({ host, port, isOnline, online }: TableAddress, page: ServerAddress): string {
  if (!isOnline) {
    if (!host.trim()) throw new Error('Informe o endereço do Mestre.')
    return socketUrl({ ...page, host: host.trim(), port: port.trim() })
  }
  const url = readUrl(online.trim().replace(/^http/, 'ws'))
  if (!url || !/^wss?:$/.test(url.protocol)) throw new Error('Não entendi o endereço. Cole o link que o Mestre mandou.')
  return `${url.protocol}//${url.host}`
}

function ask<Type extends 'welcome' | 'character_list'>(url: string, question: object, expected: Type) {
  return new Promise<{ ws: WebSocket, answer: Extract<Answer, { type: Type }> }>((resolve, reject) => {
    const ws = new WebSocket(url)
    const finish = () => {
      clearTimeout(timer)
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null
    }
    const fail = (message: string) => {
      finish()
      ws.close()
      reject(new Error(message))
    }
    const timer = setTimeout(() => fail('O servidor demorou demais para responder. Tente de novo.'), WAIT_MS)

    ws.onopen = () => ws.send(JSON.stringify(question))
    ws.onerror = () => fail('Não consegui chegar à mesa. Confira o endereço e se o servidor do Mestre está ligado.')
    ws.onclose = () => fail('O servidor encerrou a conexão. Tente de novo.')
    ws.onmessage = ({ data }) => {
      let answer: Answer
      try {
        answer = readMessage<Answer>(data, url)
      } catch {
        fail('Não entendi a resposta do servidor. Confira o endereço.')
        return
      }
      if (answer.type === 'error') fail(answer.message || 'O servidor recusou a entrada.')
      if (answer.type !== expected) return
      finish()
      if (answer.type === 'welcome') holdMessages(ws)
      resolve({ ws, answer: answer as Extract<Answer, { type: Type }> })
    }
  })
}

export async function findHeroes(url: string, campaignCode: string): Promise<HeroChoice[]> {
  const { ws, answer } = await ask(url, { type: 'get_characters', campaignCode }, 'character_list')
  ws.close()
  return (answer.characters ?? []).map(hero => (typeof hero === 'string' ? { id: hero, name: hero } : hero))
}

export async function joinWithTicket(url: string, campaignCode: string, ticket: string): Promise<PlayerSession> {
  const pass = readPass(ticket)
  const session = await joinTable(url, campaignCode, { id: null, name: TICKET_NAME }, '', pass ? { pass } : { ticket })
  if (session.pass) keepPass(ticket, session.pass)
  return session
}

export async function joinTable(
  url: string, campaignCode: string, hero: { id: string | number | null, name: string }, password: string, credential: { ticket?: string, pass?: string } = {},
): Promise<PlayerSession> {
  const playerName = hero.name.trim()
  const { ws, answer } = await ask(url, {
    type: 'join',
    playerName,
    campaignCode,
    characterId: hero.id ?? undefined,
    characterPassword: password || undefined,
    ...credential,
  }, 'welcome')
  const { playerId, characterId, resumeToken, pass, gameState, mapState, quests, notes } = answer
  return {
    ws,
    wsUrl: url,
    playerId,
    playerName: answer.playerName ?? playerName,
    characterId: characterId ?? hero.id,
    characterPassword: password,
    resumeToken,
    pass,
    campaignCode,
    gameState,
    mapState,
    quests,
    notes,
  }
}
