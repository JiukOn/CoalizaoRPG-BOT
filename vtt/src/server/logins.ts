import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { RespostaDoLogin } from '@coalizao/compartilhado/mensagens.ts'

const ANSWER_MS = 8000
const KEEP_MS = 30 * 24 * 60 * 60_000

export interface Login {
  character: string
  account?: string
}

interface SavedLogin extends Login {
  salt: string
  hash: string
  savedAt: number
}

export const keyOf = (user: string) => user.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
const digest = (password: string, salt: string) => scryptSync(password.trim(), Buffer.from(salt, 'base64url'), 32)

function readSaved(file: string): Map<string, SavedLogin> {
  try {
    return new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8')) as Record<string, SavedLogin>))
  } catch {
    return new Map()
  }
}

export type Logins = ReturnType<typeof createLogins>

export function createLogins(file: string, now = Date.now, answerMs = ANSWER_MS) {
  const saved = readSaved(file)
  const waiting = new Map<string, (answer: RespostaDoLogin | null) => void>()

  const save = () => {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(Object.fromEntries(saved), null, 2), { mode: 0o600 })
  }

  const recall = (user: string, password: string): Login | null => {
    const login = saved.get(keyOf(user))
    if (!login || login.savedAt + KEEP_MS <= now()) return null
    if (!timingSafeEqual(digest(password, login.salt), Buffer.from(login.hash, 'base64url'))) return null
    return { character: login.character, account: login.account }
  }

  return {
    recall,

    remember(user: string, password: string, { character, account }: Login) {
      const salt = randomBytes(16).toString('base64url')
      saved.set(keyOf(user), { character, account, salt, hash: digest(password, salt).toString('base64url'), savedAt: now() })
      save()
    },

    forget(user: string, password: string) {
      if (!recall(user, password)) return
      saved.delete(keyOf(user))
      save()
    },

    clear() {
      saved.clear()
      save()
    },

    ask(send: (request: string) => void): Promise<RespostaDoLogin | null> {
      const request = randomUUID()
      return new Promise(resolve => {
        const finish = (answer: RespostaDoLogin | null) => {
          clearTimeout(timer)
          waiting.delete(request)
          resolve(answer)
        }
        const timer = setTimeout(() => finish(null), answerMs)
        waiting.set(request, finish)
        send(request)
      })
    },

    answer(message: RespostaDoLogin) {
      waiting.get(message.pedido)?.(message)
    },
  }
}
