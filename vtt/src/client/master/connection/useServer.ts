import type { CombateFeito, FichaDaMesa, FichasDoBot } from '@coalizao/compartilhado/mensagens.ts'
import type { ComandoDoBot } from '@coalizao/compartilhado/comandos.ts'
import type { NomesDoCatalogo } from '@coalizao/compartilhado/mensagens.ts'
import type { RollRequest } from '../../../protocol/rollRequests.ts'
import { createContext, useContext } from 'react'
import type { DiscordStatus } from '../../../protocol/discord.ts'
import type { InternetStatus } from '../../../protocol/internet.ts'

export type ServerStatus = 'closed' | 'connecting' | 'online' | 'failed' | 'refused'

export interface ConnectedPlayer {
  id: string
  name: string
}

export type Broadcast = (type: string, content: object) => boolean

export interface RollRequests {
  requests: RollRequest[]
  problem: string
}

export interface Server {
  status: ServerStatus
  isOnline: boolean
  url: string
  sessionCode: string
  addresses: string[]
  players: ConnectedPlayer[]
  refusal: string
  open: () => void
  close: () => void
  enter: (password: string) => void
  renewCode: () => void
  internet: InternetStatus
  openInternet: () => void
  closeInternet: () => void
  discord: DiscordStatus
  pairDiscord: (code: string) => void
  unpairDiscord: () => void
  setDiscordOpensInternet: (isOn: boolean) => void
  sheets: FichasDoBot | null
  sendSheet: (message: FichaDaMesa) => boolean
  publishStory: (texto: string) => boolean
  answerBattle: (message: CombateFeito) => boolean
  catalog: NomesDoCatalogo | null
  rollRequests: RollRequests
  sendCommand: (command: ComandoDoBot) => boolean
  broadcast: Broadcast
}

export const ServerContext = createContext<Server | null>(null)

export function useServer(): Server {
  const server = useContext(ServerContext)
  if (!server) throw new Error('useServer precisa estar dentro de ServerProvider')
  return server
}
