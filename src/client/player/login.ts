import { socketUrl, type ServerAddress } from '../serverAddress.ts'
import type { PlayerSession, TableSnapshot } from './session.ts'

export type ConnectionMode = 'local' | 'relay' | 'custom'

export interface TableAddress {
  mode: ConnectionMode
  host: string
  port: string
  relay: string
  custom: string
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
}

interface Welcome extends TableSnapshot {
  type: 'welcome'
  playerId: string
  characterId?: string | number | null
  resumeToken?: string
}

type Answer =
  | Welcome
  | { type: 'character_list', characters?: (HeroChoice | string)[] }
  | { type: 'error', message?: string }

export const CODE_LENGTH = 6
const SOCKET_ADDRESS = /^wss?:\/\/.+/
const WAIT_MS = 8000

export const cleanCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)

export function readInvite({ search, hash }: Pick<Location, 'search' | 'hash'>): Invite {
  const params = new URLSearchParams(search || hash.split('?')[1] || '')
  return {
    code: cleanCode(params.get('code') ?? params.get('room') ?? ''),
    name: params.get('name') ?? '',
    server: params.get('server') ?? '',
  }
}

export function getTableUrl({ mode, host, port, relay, custom }: TableAddress, page: ServerAddress): string {
  if (mode === 'local') {
    if (!host.trim()) throw new Error('Informe o endereço do Mestre.')
    return socketUrl({ ...page, host: host.trim(), port: port.trim() })
  }
  const address = (mode === 'relay' ? relay : custom).trim()
  if (!SOCKET_ADDRESS.test(address)) throw new Error('O endereço precisa começar com wss:// ou ws://. Peça ao Mestre o endereço completo.')
  return address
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
        answer = JSON.parse(data)
      } catch {
        fail('Não entendi a resposta do servidor. Confira o endereço.')
        return
      }
      if (answer.type === 'error') fail(answer.message || 'O servidor recusou a entrada.')
      if (answer.type !== expected) return
      finish()
      resolve({ ws, answer: answer as Extract<Answer, { type: Type }> })
    }
  })
}

export async function findHeroes(url: string, campaignCode: string): Promise<HeroChoice[]> {
  const { ws, answer } = await ask(url, { type: 'get_characters', campaignCode }, 'character_list')
  ws.close()
  return (answer.characters ?? []).map(hero => (typeof hero === 'string' ? { id: hero, name: hero } : hero))
}

export async function joinTable(url: string, campaignCode: string, hero: { id: string | number | null, name: string }, password: string): Promise<PlayerSession> {
  const playerName = hero.name.trim()
  const { ws, answer } = await ask(url, {
    type: 'join',
    playerName,
    campaignCode,
    characterId: hero.id ?? undefined,
    characterPassword: password || undefined,
  }, 'welcome')
  const { playerId, characterId, resumeToken, gameState, mapState, quests, notes } = answer
  return {
    ws,
    wsUrl: url,
    playerId,
    playerName,
    characterId: characterId ?? hero.id,
    characterPassword: password,
    resumeToken,
    campaignCode,
    gameState,
    mapState,
    quests,
    notes,
  }
}
