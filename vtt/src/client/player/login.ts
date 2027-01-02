import { socketUrl, type ServerAddress } from '../serverAddress.ts'
import { holdMessages, readMessage } from './inbox.ts'
import type { PlayerSession, TableSnapshot } from './session.ts'

export interface TableAddress {
  host: string
  port: string
  isOnline: boolean
  online: string
}

export interface Invite {
  code: string
  server: string
  ticket: string
}

interface Welcome extends TableSnapshot {
  type: 'welcome'
  playerName: string
  pass?: string
  playerId: string
  characterId: string | number
  resumeToken?: string
}

type Answer = Welcome | { type: 'error', message?: string }

type Credential = { username: string, password: string } | { ticket: string } | { pass: string }

export interface Entry {
  url: string
  code: string
  pass: string
  ticket: string
}

export const CODE_LENGTH = 6
const WAIT_MS = 15_000
const ENTRY_KEY = 'vtp_entry'
const USER_KEY = 'vtp_username'

export const readUsername = () => localStorage.getItem(USER_KEY) ?? ''

export function readEntry({ code, ticket }: Pick<Invite, 'code' | 'ticket'>): Entry | null {
  try {
    const entry = JSON.parse(sessionStorage.getItem(ENTRY_KEY) ?? 'null') as Entry | null
    return entry && (!code || entry.code === code) && (!ticket || entry.ticket === ticket) ? entry : null
  } catch {
    return null
  }
}

export const forgetEntry = () => sessionStorage.removeItem(ENTRY_KEY)

export function keepPass(pass: string) {
  const entry = readEntry({ code: '', ticket: '' })
  if (entry) sessionStorage.setItem(ENTRY_KEY, JSON.stringify({ ...entry, pass }))
}

export const cleanCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)

export function readInvite({ search, hash }: Pick<Location, 'search' | 'hash'>): Invite {
  const params = new URLSearchParams(search || hash.split('?')[1] || '')
  return {
    code: cleanCode(params.get('code') ?? params.get('room') ?? ''),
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

function ask(url: string, question: object) {
  return new Promise<{ ws: WebSocket, answer: Welcome }>((resolve, reject) => {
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
      if (answer.type !== 'welcome') return
      finish()
      holdMessages(ws)
      resolve({ ws, answer })
    }
  })
}

export async function joinTable(url: string, campaignCode: string, credential: Credential, ticket = ''): Promise<PlayerSession> {
  const { ws, answer } = await ask(url, { type: 'join', campaignCode, ...credential })
  const { playerId, playerName, characterId, resumeToken, pass, gameState, mapState, quests, notes } = answer
  if ('username' in credential) localStorage.setItem(USER_KEY, credential.username)
  if (pass) sessionStorage.setItem(ENTRY_KEY, JSON.stringify({ url, code: campaignCode, pass, ticket } satisfies Entry))
  return { ws, wsUrl: url, playerId, playerName, characterId, resumeToken, pass, campaignCode, gameState, mapState, quests, notes }
}
