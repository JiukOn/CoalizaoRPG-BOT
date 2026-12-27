import type { NomeDeComando } from '@coalizao/compartilhado/comandos.ts'

export interface DiscordStatus {
  isPaired: boolean
  isBotHere: boolean
  opensInternet: boolean
  name?: string
  problem?: string
  copiedAt?: number
}

export interface BotAnswer {
  type: 'bot_resposta'
  comando: NomeDeComando
  titulo: string
  texto: string
  rodape?: string
  quem: string
  todos: boolean
}
