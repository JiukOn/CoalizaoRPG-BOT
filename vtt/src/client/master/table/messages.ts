import type { BotAnswer } from '../../../protocol/discord.ts'
import { generateUUID } from '../../uuid.ts'

export interface ChatMessage {
  id: string
  time: string
  sender: string
  text: string
  type: 'chat' | 'roll'
  target?: string | null
  isWhisper?: boolean
  answer?: BotAnswer
}

interface ChatEvent {
  type?: string
  sender?: string
  from?: string
  text?: string
  target?: string | null
  isWhisper?: boolean
}

interface RollEvent {
  from?: string
  data?: { playerName?: string, author?: string, diceType?: string, result?: number }
}

const STORAGE_KEY = 'vtt_master_chat'
const LIMIT = 100

export const MASTER = 'Mestre'

export const clock = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

const stamp = () => ({ id: generateUUID(), time: clock() })

export const fromMaster = (text: string, type: ChatMessage['type'] = 'chat', target: string | null = null): ChatMessage => ({ ...stamp(), sender: MASTER, text, type, target, isWhisper: target !== null })

export function fromChat({ sender, from, text = '', target = null, isWhisper = false }: ChatEvent): ChatMessage | null {
  const author = sender || from || 'Jogador'
  return author === MASTER ? null : { ...stamp(), sender: author, text, type: 'chat', target, isWhisper }
}

export function fromRoll({ from, data = {} }: RollEvent): ChatMessage {
  return { ...stamp(), sender: from || data.playerName || data.author || 'Jogador', text: `Rolou ${data.diceType || 'd20'}: ${data.result ?? '?'}`, type: 'roll' }
}

export const fromBot = (answer: BotAnswer): ChatMessage => ({ ...stamp(), sender: answer.titulo, text: answer.texto, type: 'chat', isWhisper: !answer.todos, answer })

export const addMessage = (messages: ChatMessage[], message: ChatMessage) => [...messages, message].slice(-LIMIT)

export function readMessages(): ChatMessage[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

export function saveMessages(messages: ChatMessage[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(messages))
  } catch (error) {
    console.warn('Não consegui guardar a conversa:', error)
  }
}
