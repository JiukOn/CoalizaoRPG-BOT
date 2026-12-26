import type { Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import { mensagemDoBotSchema } from '@coalizao/compartilhado/mensagens.ts'
import { doorMessageSchema, hostMessageSchema, playerMessageSchema } from '../protocol/messages.ts'
import { answerAtDoor } from './doorMessages.ts'
import { answerBot } from './botMessages.ts'
import { dropQuestions } from './botCommands.ts'
import { watchHeroes } from './highlights.ts'
import { answerHost } from './hostMessages.ts'
import { isLocalRequest, originOf } from './localAccess.ts'
import { describeError, log } from './log.ts'
import { answerPlayer } from './playerMessages.ts'
import type { Client, Room } from './room.ts'

const MAX_MESSAGE = 100 * 1024 * 1024
const HEARTBEAT_MS = 15_000
const COMPRESSION = { threshold: 1024, serverNoContextTakeover: true, clientNoContextTakeover: true }

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function answer(room: Room, client: Client, content: unknown) {
  if (client.role === 'host') answerHost(room, client, hostMessageSchema.parse(content))
  else if (client.role === 'player') answerPlayer(room, client, playerMessageSchema.parse(content))
  else if (client.role === 'bot') answerBot(room, client, mensagemDoBotSchema.parse(content))
  else answerAtDoor(room, client, doorMessageSchema.parse(content))
}

function receive(room: Room, client: Client, text: string) {
  const content = parse(text)
  try {
    answer(room, client, content)
    room.tellBattle()
    watchHeroes(room)
  } catch (error) {
    const type = String((content as { type?: unknown } | null)?.type)
    log('warn', `Mensagem ${type} recusada (${client.playerName || client.role}): ${describeError(error)}`)
    room.send(client, { type: 'error', code: 'invalid_message', message: 'A mesa não entendeu esse pedido.' })
  }
}

export function acceptConnections(server: Server, room: Room) {
  const sockets = new WebSocketServer({ server, maxPayload: MAX_MESSAGE, perMessageDeflate: COMPRESSION })
  const alive = new WeakSet<WebSocket>()

  const heartbeat = setInterval(() => {
    for (const { ws } of room.clients) {
      if (!alive.delete(ws)) ws.terminate()
      else ws.ping()
    }
  }, HEARTBEAT_MS)
  sockets.on('close', () => clearInterval(heartbeat))

  sockets.on('connection', (ws, request) => {
    const client: Client = { ws, role: 'unknown', isLocal: isLocalRequest(request), origin: originOf(request), playerName: '', playerId: '', characterId: null, resumeToken: '' }
    room.clients.add(client)
    alive.add(ws)
    ws.on('pong', () => { alive.add(ws) })
    ws.on('message', data => receive(room, client, String(data)))
    ws.on('error', error => log('warn', `Conexão com problema: ${error.message}`))
    ws.on('close', () => {
      if (!room.clients.delete(client) || client.role === 'unknown') return
      if (client.role === 'bot') {
        if (room.bots().length === 0) {
          room.sheets = null
          room.catalogNames = null
          room.showCatalog()
          dropQuestions(room)
        }
        return room.tellDiscord()
      }
      room.tellBots()
      room.tellBattle()
      if (client.role === 'host') return room.showSheets(room.hosts()[0])
      const { playerName, playerId } = client
      log('info', `${playerName} saiu da mesa.`)
      room.toHost({ type: 'player_left', playerName, playerId })
    })
  })

  return sockets
}
