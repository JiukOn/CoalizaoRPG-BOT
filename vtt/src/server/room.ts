import { randomInt } from 'node:crypto'
import type { Acontecimento, CatalogoDoBot, FichasDoBot, MensagemDaMesa } from '@coalizao/compartilhado/mensagens.ts'
import type { WebSocket } from 'ws'
import type { InternetStatus } from '../protocol/internet.ts'
import type { RollRequest } from '../protocol/rollRequests.ts'
import type { MapState } from '../rules/mapPatch.ts'
import type { Access } from './access.ts'
import type { Questions } from './botCommands.ts'
import type { CampaignCopies } from './campaignCopies.ts'
import type { Catalog } from './catalog.ts'
import type { Discord } from './discord.ts'
import type { GameState, Id, TableEntity } from './gameState.ts'
import type { HeroMarks } from './highlights.ts'
import type { Internet } from './internet.ts'
import type { Logins } from './logins.ts'
import { log } from './log.ts'
import type { createPlayerNotes } from './playerNotes.ts'
import { createPictures } from './pictures.ts'
import { createPlayerSync } from './playerSync.ts'
import { viewBattle } from './publicBattle.ts'
import { createTickets } from './tickets.ts'

export interface Client {
  ws: WebSocket
  role: 'unknown' | 'host' | 'player' | 'bot'
  isLocal: boolean
  origin: string
  playerName: string
  playerId: string
  characterId: Id | null
  resumeToken: string
  account?: string
}

interface Setup {
  access: Access
  logins: Logins
  copies: CampaignCopies
  openInternet: (onChange: (status: InternetStatus) => void) => Internet
  openDiscord: (onChange: () => void) => Discord
  catalog: Catalog
  notes: ReturnType<typeof createPlayerNotes>
}

const OPEN = 1
const MAX_WAITING_BYTES = 16 * 1024 * 1024
const MAX_MISSED = 200
const MAX_ROLL_TEXT = 1500
const BATTLE_SETTLE_MS = 250
const KEPT_FOR_MASTER = new Set(['token_move', 'combat_event', 'dice_roll', 'chat_message'])
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 6
const CODE = new RegExp(`^[A-Z0-9]{${CODE_LENGTH}}$`)

const createCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('')

export type Room = ReturnType<typeof createRoom>

export function createRoom(setup: Setup) {
  const clients = new Set<Client>()
  const inRole = (role: Client['role']) => [...clients].filter(client => client.role === role)

  const pictures = createPictures()
  let missed: object[] = []
  let toldBattle = ''
  let battleTimer: NodeJS.Timeout | undefined

  const send = ({ ws, role, playerName }: Client, payload: object) => {
    if (ws.readyState !== OPEN) return
    ws.send(JSON.stringify(payload))
    if (role !== 'player' || ws.bufferedAmount <= MAX_WAITING_BYTES) return
    log('warn', `A conexão de ${playerName} não está dando conta e vai recomeçar.`)
    ws.terminate()
  }

  const discord = setup.openDiscord(() => room.tellDiscord())

  const room = {
    ...setup,
    clients,
    pictures,
    discord,
    tickets: createTickets(() => discord.link()?.chave ?? null),
    code: createCode(),
    gameState: null as GameState | null,
    mapState: null as MapState | null,
    roster: [] as TableEntity[],
    quests: [] as object[],
    questions: new Map() as Questions,
    rollRequests: [] as RollRequest[],
    catalogNames: null as CatalogoDoBot | null,
    sheets: null as FichasDoBot | null,
    heroMarks: new Map() as HeroMarks,
    revealed: new Set<string>(),
    copiedAt: null as number | null,

    players: () => inRole('player'),
    hosts: () => inRole('host'),
    bots: () => inRole('bot'),
    send,

    toHost(payload: object) {
      const hosts = inRole('host')
      for (const host of hosts) send(host, payload)
      if (hosts.length === 0 && 'type' in payload && KEPT_FOR_MASTER.has(String(payload.type))) missed = [...missed, payload].slice(-MAX_MISSED)
    },

    tellMissed(host: Client) {
      for (const payload of missed) send(host, payload)
      missed = []
    },

    toPlayers(payload: object, except?: Client) {
      for (const player of inRole('player')) if (player !== except) send(player, payload)
    },

    discordStatus: () => ({ ...discord.status(), isBotHere: inRole('bot').length > 0, ...(room.copiedAt && { copiedAt: room.copiedAt }) }),

    tellDiscord() {
      room.toHost({ type: 'discord_status', discord: room.discordStatus() })
    },

    tellBots() {
      const state = {
        type: 'bot_mesa',
        codigo: room.code,
        mestre: inRole('host').length > 0,
        jogadores: inRole('player').map(({ playerName }) => playerName),
      } satisfies MensagemDaMesa
      for (const bot of inRole('bot')) send(bot, state)
    },

    showCatalog(reader?: Client) {
      const message = { type: 'bot_catalogo', nomes: room.catalogNames }
      for (const client of reader ? [reader] : [...inRole('host'), ...inRole('player')]) send(client, message)
    },

    showSheets(host?: Client) {
      if (host && room.sheets) send(host, { ...room.sheets, recomecar: true })
    },

    tellBattle(isNewBot = false) {
      if (isNewBot) toldBattle = ''
      if (battleTimer || inRole('bot').length === 0) return
      battleTimer = setTimeout(() => {
        battleTimer = undefined
        const message = { type: 'bot_combate', combate: viewBattle(room) } satisfies MensagemDaMesa
        const text = JSON.stringify(message)
        if (text === toldBattle) return
        toldBattle = text
        for (const bot of inRole('bot')) send(bot, message)
      }, BATTLE_SETTLE_MS)
      battleTimer.unref()
    },

    tellHighlight(highlight: Acontecimento) {
      for (const bot of inRole('bot')) send(bot, { type: 'bot_acontecimento', ...highlight } satisfies MensagemDaMesa)
    },

    tellRoll(quem: string, texto: string) {
      for (const bot of inRole('bot')) send(bot, { type: 'bot_rolagem', quem, texto: texto.slice(0, MAX_ROLL_TEXT) } satisfies MensagemDaMesa)
    },

    renewCode() {
      room.code = createCode()
      room.toHost({ type: 'code_changed', sessionCode: room.code })
      room.tellBots()
      log('info', `Código novo da mesa: ${room.code}`)
    },

    restoreCode(code = '') {
      if (CODE.test(code) && room.players().length === 0) room.code = code
    },
  }

  const sync = createPlayerSync({
    players: room.players,
    gameState: () => room.gameState,
    mapState: () => room.mapState,
    pictures,
  })

  const internet = setup.openInternet(status => {
    room.toHost({ type: 'internet_status', internet: status })
    if (status.state !== 'opening') discord.announce(status.address ?? null)
  })

  return Object.assign(room, { sync, internet })
}
