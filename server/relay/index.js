/* global process */
/**
 * VTP Coalizão — Relay Server (Phase 7B)
 * WebSocket relay server for Host ↔ Player connections via internet.
 *
 * Características:
 *   • Totalmente stateless: nenhum dado da campanha é persistido
 *   • Suporta múltiplas salas simultâneas (uma por código de sessão)
 *   • TLS/WSS gerenciado pela plataforma de deploy (Railway, Render, Fly.io)
 *   • Compatível com o protocolo WebSocket do servidor local (Fase 7A)
 *
 * Deploy (Railway / Render / Fly.io):
 *   • Defina a variável de ambiente PORT (as plataformas fazem isso automaticamente)
 *   • Variável ALLOWED_ORIGIN: domínio do frontend (default: * para dev)
 *
 * Uso local para desenvolvimento:
 *   node relay/index.js
 *   PORT=4001 node relay/index.js
 */

import express from 'express'
import http from 'http'
import { WebSocketServer } from 'ws'
import { randomInt, randomUUID } from 'node:crypto'
import { validateMasterMessage, validatePlayerMessage } from '../../shared/schemas/wsMessages.js'
import {
  applyEntityChanges, applyPlayerDamage, checkHeroPassword, filterPlayerChanges,
  findEntityKey, findHero, ownsEntity, resolvePlayerAttack,
  viewEntityChanges, viewGameState, viewMapState, viewTurnChange,
} from '../../shared/utils/sessionRules.js'

// ── Server setup ──────────────────────────────────────────────────────────────
const app    = express()
const server = http.createServer(app)
const wss    = new WebSocketServer({ server })

app.use(express.json())

// ── CORS headers ──────────────────────────────────────────────────────────────
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*'
app.use((_req, res, next) => {
  res.header('Access-Control-Allow-Origin', ALLOWED_ORIGIN)
  res.header('Access-Control-Allow-Headers', 'Content-Type')
  next()
})

// ── Room state (in-memory only, resets on restart) ────────────────────────────
// rooms: Map<sessionCode, Room>
// Room: { code, host: ClientInfo|null, players: Map<clientId, ClientInfo>, cachedGameState, cachedMapState, cachedRoster, cachedQuests }
// ClientInfo: { clientId, ws, playerName?, playerId? }
const rooms = new Map()

function getOrCreateRoom(code) {
  if (!rooms.has(code)) {
    rooms.set(code, {
      code,
      host: null,
      hostToken: randomUUID(),
      players: new Map(),
      cachedGameState: null,
      cachedMapState:  null,
      cachedRoster:    [],
      cachedQuests:    [],
    })
  }
  return rooms.get(code)
}

function cleanupRoom(code) {
  const room = rooms.get(code)
  if (!room) return
  if (!room.host && room.players.size === 0) {
    if (room.orphanTimer) clearTimeout(room.orphanTimer)
    rooms.delete(code)
    console.log(`[Relay] Room ${code} removed (empty)`)
  }
}

// ── REST endpoints ────────────────────────────────────────────────────────────

// Health check — usado por plataformas de deploy e IniciarDev.bat
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    rooms: rooms.size,
    players: [...rooms.values()].reduce((n, r) => n + r.players.size, 0),
  })
})

// Status de uma sala específica — útil para o painel do Mestre
app.get('/api/room/:code', (req, res) => {
  const room = rooms.get(req.params.code.toUpperCase())
  if (!room) {
    return res.status(404).json({ error: 'Sala não encontrada ou host desconectado.' })
  }
  res.json({
    code: room.code,
    hostOnline: !!room.host,
    playerCount: room.players.size,
    players: [...room.players.values()].map(p => ({ name: p.playerName, id: p.playerId })),
  })
})

// ── WebSocket ─────────────────────────────────────────────────────────────────
// Tracks all active connections: clientId → { ws, roomCode?, role? }
const clients = new Map()

wss.on('connection', (ws) => {
  const clientId = randomUUID()
  clients.set(clientId, { ws, roomCode: null, role: 'unknown' })

  ws.on('message', (raw) => {
    let msg
    try { msg = JSON.parse(raw) } catch { return }
    handleMessage(clientId, ws, msg)
  })

  ws.on('close', () => onClientDisconnect(clientId))
  ws.on('error', (err) => {
    console.error(`[WS] Client error ${clientId}:`, err.message)
    onClientDisconnect(clientId)
  })

  // Ping/pong para manter conexão viva (proxies fecham idle connections)
  ws.isAlive = true
  ws.on('pong', () => { ws.isAlive = true })
})

// Heartbeat: verifica conexões a cada 30 s
const heartbeatInterval = setInterval(() => {
  for (const { ws } of clients.values()) {
    if (!ws.isAlive) { ws.terminate(); continue }
    ws.isAlive = false
    ws.ping()
  }
}, 30_000)

wss.on('close', () => clearInterval(heartbeatInterval))

function onClientDisconnect(clientId) {
  const meta = clients.get(clientId)
  if (!meta) return
  clients.delete(clientId)

  const { roomCode, role } = meta
  if (!roomCode) return

  const room = rooms.get(roomCode)
  if (!room) return

  if (role === 'host') {
    if (room.host?.clientId !== clientId) return
    room.host = null
    // Notify all players in room that host disconnected
    for (const player of room.players.values()) {
      safeSend(player.ws, { type: 'host_disconnected', message: 'O Mestre se desconectou.' })
    }
    console.log(`[Relay] Host disconnected from room ${roomCode}`)
    // Set a 5-minute timeout to clean up the room if host does not reconnect
    if (room.orphanTimer) clearTimeout(room.orphanTimer)
    room.orphanTimer = setTimeout(() => {
      if (!room.host) {
        for (const player of room.players.values()) {
          safeSend(player.ws, { type: 'error', message: 'Sessão encerrada por inatividade do Mestre.' })
          player.ws.close()
        }
        room.players.clear()
        cleanupRoom(roomCode)
      }
    }, 5 * 60 * 1000)
  } else if (role === 'player') {
    const player = room.players.get(clientId)
    if (player) {
      room.players.delete(clientId)
      if (room.host) {
        safeSend(room.host.ws, {
          type: 'player_left',
          playerName: player.playerName,
          playerId: player.playerId,
        })
      }
      console.log(`[Relay] Player ${player.playerName} left room ${roomCode}`)
    }
  }

  cleanupRoom(roomCode)
}

function handleMessage(clientId, ws, msg) {
  const meta = clients.get(clientId)
  if (!meta) return

  if (!msg || typeof msg !== 'object' || !msg.type) {
    console.warn(`[Relay] Invalid payload from client ${clientId}: ${msg?.type}`)
    safeSend(ws, { type: 'error', message: 'Payload inválido.' })
    return
  }

  let isValid = false
  if (meta.role === 'host') {
    if (msg.type === 'ping') isValid = true
    else isValid = validateMasterMessage(msg).success
  } else if (meta.role === 'player') {
    isValid = validatePlayerMessage(msg).success
  } else {
    if (msg.type === 'host_hello' || msg.type === 'host_auth') isValid = validateMasterMessage(msg).success
    else if (['join', 'get_characters', 'ping'].includes(msg.type)) isValid = validatePlayerMessage(msg).success
  }

  if (!isValid) {
    console.warn(`[Relay] Invalid payload from client ${clientId}: ${msg?.type}`)
    safeSend(ws, { type: 'error', message: 'Payload inválido.' })
    return
  }

  switch (msg.type) {

    // ── Host announces itself ──────────────────────────────────────────────────
    // Host sends: { type: 'host_hello', sessionCode?: string }
    // If sessionCode provided and no room exists → use it; else generate new
    case 'host_auth':
    case 'host_hello': {
      const requested = msg.sessionCode?.toUpperCase()?.trim()
      const code = /^[A-Z0-9]{6}$/.test(requested || '') ? requested : generateRelayCode()
      const existing = rooms.get(code)

      if (existing && existing.hostToken !== msg.hostToken) {
        safeSend(ws, { type: 'error', code: 'room_taken', message: 'Já existe um Mestre nesta sala.' })
        return
      }

      if (meta.roomCode && meta.roomCode !== code) {
        const oldRoom = rooms.get(meta.roomCode)
        if (oldRoom?.host?.clientId === clientId) oldRoom.host = null
        cleanupRoom(meta.roomCode)
      }

      const room = getOrCreateRoom(code)
      if (room.orphanTimer) {
        clearTimeout(room.orphanTimer)
        room.orphanTimer = null
      }
      const replaced = room.host
      room.host = { clientId, ws, playerName: null, playerId: null }
      if (replaced && replaced.clientId !== clientId) replaced.ws.close()

      meta.roomCode = code
      meta.role = 'host'

      console.log(`[Relay] Host connected → room ${code}`)
      safeSend(ws, { type: 'host_welcome', sessionCode: code, hostToken: room.hostToken })
      for (const player of room.players.values()) {
        safeSend(ws, { type: 'player_joined', playerName: player.playerName, playerId: player.playerId })
      }
      break
    }

    // ── Player joins a room ────────────────────────────────────────────────────
    case 'join': {
      const code = msg.campaignCode?.toUpperCase()?.trim()

      if (!code || !rooms.has(code)) {
        safeSend(ws, { type: 'error', code: 'invalid_code', message: 'Código de campanha inválido ou sala não existe.' })
        return
      }

      const room = rooms.get(code)
      if (!room.host) {
        safeSend(ws, { type: 'error', code: 'host_offline', message: 'O Mestre ainda não está conectado. Tente novamente em alguns segundos.' })
        return
      }
      if (!msg.playerName?.trim()) {
        safeSend(ws, { type: 'error', message: 'Nome do jogador obrigatório.' })
        return
      }

      const playerName = msg.playerName.trim()
      const previous = msg.resumeToken
        ? [...room.players.values()].find(p => p.resumeToken === msg.resumeToken)
        : null
      const others = [...room.players.values()].filter(p => p !== previous && p.clientId !== clientId)

      if (others.length >= 8) {
        safeSend(ws, { type: 'error', code: 'room_full', message: 'Sala cheia (máximo 8 jogadores).' })
        return
      }

      const hero = findHero(room.cachedRoster, room.cachedGameState, { characterId: msg.characterId, playerName })
      if (hero && !checkHeroPassword(hero, msg.characterPassword)) {
        safeSend(ws, { type: 'error', code: 'wrong_password', message: 'Senha incorreta para este personagem.' })
        return
      }

      const characterId = hero?.id ?? null
      const alreadyOnline = others.some(p =>
        p.playerName.toLowerCase() === playerName.toLowerCase() ||
        (characterId != null && String(p.characterId) === String(characterId))
      )
      if (alreadyOnline) {
        safeSend(ws, { type: 'error', code: 'already_online', message: 'Este personagem já está conectado na sessão.' })
        return
      }

      const playerId = previous?.playerId || randomUUID()
      const resumeToken = randomUUID()
      if (previous && previous.clientId !== clientId) {
        room.players.delete(previous.clientId)
        previous.ws.close()
      }

      room.players.set(clientId, { clientId, ws, playerName, playerId, characterId, resumeToken })
      meta.roomCode = code
      meta.role = 'player'

      console.log(`[Relay] Player ${playerName} → room ${code} (${room.players.size}/8)`)

      safeSend(ws, {
        type: 'welcome',
        playerId,
        playerName,
        characterId,
        resumeToken,
        gameState: viewGameState(room.cachedGameState, characterId),
        mapState:  viewMapState(room.cachedMapState),
        quests:    room.cachedQuests || [],
      })

      // Notify host
      safeSend(room.host.ws, { type: 'player_joined', playerName, playerId })
      break
    }

    // ── Pre-join: player fetches character list before committing ─────────────
    case 'get_characters': {
      const code = msg.campaignCode?.toUpperCase()?.trim()
      const room = rooms.get(code)
      if (!room) {
        safeSend(ws, { type: 'error', code: 'invalid_code', message: 'Código de campanha inválido ou sala não existe.' })
        return
      }
      let characters = []
      if (room.cachedRoster && room.cachedRoster.length > 0) {
        characters = room.cachedRoster.map(c => ({
          id: c.id,
          name: c.name,
          classId: c.classId,
          level: c.level,
          avatar: c.avatar,
          hasPassword: Boolean(c.password && c.password.trim().length > 0),
        }))
      } else if (room.cachedGameState?.order) {
        characters = room.cachedGameState.order.map(e => ({
          id: e.id || e.tableId,
          name: e.name,
          hasPassword: false,
        }))
      }
      safeSend(ws, { type: 'character_list', characters })
      break
    }

    // ── Host → cache character roster ─────────────────────────────────────────
    case 'roster_update': {
      if (meta.role !== 'host') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      if (Array.isArray(msg.characters)) {
        room.cachedRoster = msg.characters
      }
      break
    }

    // ── Host → cache full game state (sent to late-joining players) ───────────
    case 'game_state_update': {
      if (meta.role !== 'host') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      room.cachedGameState = msg.data
      sendToPlayers(room, p => ({ type: 'game_state', data: viewGameState(msg.data, p.characterId) }))
      break
    }

    // ── Delta events: host → all players ──────────────────────────────────────
    case 'map_update': {
      if (meta.role !== 'host') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      room.cachedMapState = msg.data
      relayToPlayers(room, { type: 'map_update', data: viewMapState(msg.data) })
      break
    }

    case 'entity_update': {
      if (meta.role !== 'host') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      const updated = applyEntityChanges(room.cachedGameState, msg.data.id, msg.data.changes)
      if (updated) sendEntityChanges(room, updated, msg.data.changes)
      break
    }

    case 'turn_change': {
      if (meta.role !== 'host') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      if (room.cachedGameState && msg.data) {
        if (msg.data.order) room.cachedGameState.order = msg.data.order
        if (msg.data.round != null) room.cachedGameState.round = msg.data.round
        if (msg.data.currentIndex != null) room.cachedGameState.currentIndex = msg.data.currentIndex
      }
      sendToPlayers(room, p => ({ type: 'turn_change', data: viewTurnChange(msg.data, p.characterId) }))
      break
    }

    case 'combat_event': {
      const room = rooms.get(meta.roomCode)
      if (!room) return
      if (meta.role === 'host') {
        relayToPlayers(room, { type: 'combat_event', data: msg.data })
      } else if (meta.role === 'player') {
        const player = room.players.get(clientId)
        if (room.host) {
          safeSend(room.host.ws, {
            type: 'combat_event',
            data: msg.data,
            from: player?.playerName,
            playerId: player?.playerId,
          })
        }
        for (const [cid, p] of room.players.entries()) {
          if (cid !== clientId) {
            safeSend(p.ws, {
              type: 'combat_event',
              data: msg.data,
              from: player?.playerName,
              playerId: player?.playerId,
            })
          }
        }
      }
      break
    }

    case 'session_snapshot': {
      break
    }

    case 'map_ping': {
      const room = rooms.get(meta.roomCode)
      if (!room) return
      if (meta.role === 'host') {
        relayToPlayers(room, { type: 'map_ping', data: msg.data })
      } else if (meta.role === 'player') {
        const player = room.players.get(clientId)
        const pingData = { ...msg.data, author: player?.playerName || 'Jogador' }
        if (room.host) safeSend(room.host.ws, { type: 'map_ping', data: pingData })
        for (const [cid, p] of room.players.entries()) {
          if (cid !== clientId) safeSend(p.ws, { type: 'map_ping', data: pingData })
        }
      }
      break
    }

    case 'ambient_change':
    case 'handout_reveal':
    case 'award_xp':
    case 'scene_reveal':
    case 'npc_dialogue':
    case 'weather_change':
    case 'award_inspiration': {
      if (meta.role !== 'host') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      relayToPlayers(room, { type: msg.type, data: msg.data })
      break
    }

    case 'ambient_music_change': {
      if (meta.role !== 'host') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      const mood = msg.mood || msg.data?.mood
      relayToPlayers(room, { type: 'ambient_music_change', mood, data: { mood } })
      break
    }

    case 'quest_update': {
      if (meta.role !== 'host') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      const quests = msg.quests || msg.data?.quests || msg.data || []
      room.cachedQuests = Array.isArray(quests) ? quests : []
      relayToPlayers(room, { type: 'quest_update', quests: room.cachedQuests })
      break
    }

    case 'voice_signal': {
      const room = rooms.get(meta.roomCode)
      if (!room) return
      if (meta.role === 'host') {
        relayToPlayers(room, { type: 'voice_signal', data: msg.data })
      } else if (meta.role === 'player') {
        const player = room.players.get(clientId)
        const voiceData = { ...msg.data, sender: player?.playerName || 'Jogador' }
        if (room.host) safeSend(room.host.ws, { type: 'voice_signal', data: voiceData })
        for (const [cid, p] of room.players.entries()) {
          if (cid !== clientId) safeSend(p.ws, { type: 'voice_signal', data: voiceData })
        }
      }
      break
    }

    // ── Events: player → host & other players ─────────────────────────────────
    case 'dice_roll': {
      if (meta.role !== 'player') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      const player = room.players.get(clientId)
      const payload = {
        type: 'dice_roll',
        data: msg.data,
        from: player?.playerName,
        playerId: player?.playerId,
      }
      if (room.host) safeSend(room.host.ws, payload)
      for (const [cid, p] of room.players.entries()) {
        if (cid !== clientId) safeSend(p.ws, payload)
      }
      break
    }

    case 'token_move': {
      if (meta.role !== 'player') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      const player = room.players.get(clientId)
      const key = findEntityKey(room.cachedGameState, msg.data?.id ?? msg.data?.entityId)
      const entity = room.cachedGameState?.entityMap?.[key]
      if (!ownsEntity(player?.characterId, entity)) {
        safeSend(ws, { type: 'error', code: 'not_owner', message: 'Você só pode alterar o seu personagem.' })
        return
      }
      const changes = filterPlayerChanges(msg.data.changes ?? { mapX: msg.data.x, mapY: msg.data.y }, entity)
      if (Object.keys(changes).length === 0) return

      const updated = applyEntityChanges(room.cachedGameState, key, changes)
      safeSend(room.host?.ws, {
        type: 'token_move',
        data: { id: updated.entity.tableId ?? updated.entity.id, changes },
        from: player.playerName,
        playerId: player.playerId,
      })
      sendEntityChanges(room, updated, changes, clientId)
      break
    }

    case 'attack_request': {
      if (meta.role !== 'player') return
      const room = rooms.get(meta.roomCode)
      const player = room?.players.get(clientId)
      if (!player) return
      const result = resolvePlayerAttack({
        gameState: room.cachedGameState,
        characterId: player.characterId,
        playerName: player.playerName,
        ...msg.data,
      })
      if (!result) {
        safeSend(ws, { type: 'error', code: 'invalid_attack', message: 'Ataque inválido: confira o alvo e se o seu personagem está consciente.' })
        return
      }
      const event = { type: 'combat_event', data: result, from: player.playerName, playerId: player.playerId }
      safeSend(room.host?.ws, event)
      sendToPlayers(room, p => (p === player ? { type: 'attack_result', data: result } : event))
      break
    }

    case 'apply_damage': {
      if (meta.role !== 'player') return
      const room = rooms.get(meta.roomCode)
      const player = room?.players.get(clientId)
      if (!player) return
      const result = applyPlayerDamage({ gameState: room.cachedGameState, characterId: player.characterId, playerName: player.playerName, ...msg.data })
      if (!result) return
      const entity = room.cachedGameState.entityMap[result.key]
      safeSend(room.host?.ws, {
        type: 'token_move',
        data: { id: entity.tableId ?? entity.id, changes: result.changes },
        from: player.playerName,
        playerId: player.playerId,
      })
      sendEntityChanges(room, { key: result.key, entity }, result.changes)
      const notice = { type: 'chat_message', sender: player.playerName, text: result.text, isWhisper: false, timestamp: new Date().toISOString() }
      safeSend(room.host?.ws, notice)
      relayToPlayers(room, notice)
      break
    }

    case 'resync_request': {
      if (meta.role !== 'player') return
      const room = rooms.get(meta.roomCode)
      if (!room) return
      safeSend(ws, {
        type: 'resync',
        gameState: viewGameState(room.cachedGameState, room.players.get(clientId)?.characterId),
        mapState: viewMapState(room.cachedMapState),
        quests: room.cachedQuests || [],
      })
      break
    }

    // ── Notes: relay to host only (no disk save on relay) ─────────────────────
    case 'notes_save': {
      if (meta.role !== 'player') return
      const room = rooms.get(meta.roomCode)
      if (!room?.host) return
      const player = room.players.get(clientId)
      safeSend(room.host.ws, {
        type: 'notes_received',
        playerName: player?.playerName,
        notes: msg.notes ?? '',
      })
      break
    }

    // ── Chat Messages ─────────────────────────────────────────────────────────
    case 'chat_message': {
      const room = rooms.get(meta.roomCode)
      if (!room) return

      const text = msg.text || msg.data?.text || ''
      let sender = msg.sender || msg.data?.sender || 'Mestre'
      const target = msg.target || msg.data?.target
      const isWhisper = Boolean(msg.isWhisper || msg.data?.isWhisper)

      if (meta.role === 'player') {
        const player = room.players.get(clientId)
        if (player) sender = player.playerName
      }

      const normalizedMsg = {
        type: 'chat_message',
        sender,
        text,
        target,
        isWhisper,
        timestamp: msg.timestamp || new Date().toISOString(),
      }
      const out = JSON.stringify(normalizedMsg)

      if (isWhisper && target) {
        let targetWs = null
        if (target === 'host' || target === 'Mestre') {
          targetWs = room.host?.ws
        } else {
          for (const p of room.players.values()) {
            if (p.playerName === target) {
              targetWs = p.ws
              break
            }
          }
        }
        
        if (targetWs && targetWs.readyState === 1) {
          targetWs.send(out)
        }
        if (ws.readyState === 1 && targetWs !== ws) {
          ws.send(out)
        }
      } else {
        if (room.host?.ws.readyState === 1) room.host.ws.send(out)
        for (const p of room.players.values()) {
          if (p.ws.readyState === 1) p.ws.send(out)
        }
      }
      break
    }

    // ── Ping (client keepalive) ────────────────────────────────────────────────
    case 'ping': {
      ws.isAlive = true
      safeSend(ws, { type: 'pong' })
      break
    }

    default:
      console.warn(`[Relay] Unknown message type: ${msg.type} (client ${clientId})`)
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function safeSend(ws, payload) {
  if (ws && ws.readyState === 1 /* OPEN */) {
    ws.send(JSON.stringify(payload))
  }
}

function relayToPlayers(room, payload) {
  const data = JSON.stringify(payload)
  for (const player of room.players.values()) {
    if (player.ws.readyState === 1) player.ws.send(data)
  }
}

function sendToPlayers(room, buildPayload, exceptId = null) {
  for (const player of room.players.values()) {
    if (player.clientId !== exceptId) safeSend(player.ws, buildPayload(player))
  }
}

function sendEntityChanges(room, { key, entity }, changes, exceptId = null) {
  for (const player of room.players.values()) {
    if (player.clientId === exceptId) continue
    const visible = viewEntityChanges(entity, changes, player.characterId)
    if (Object.keys(visible).length === 0) continue
    safeSend(player.ws, { type: 'entity_update', data: { id: key, changes: visible } })
  }
}

const RELAY_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function generateRelayCode(length = 6) {
  let code = ''
  for (let i = 0; i < length; i++) {
    code += RELAY_CHARSET[randomInt(RELAY_CHARSET.length)]
  }
  return rooms.has(code) ? generateRelayCode(length) : code
}

// ── Start ─────────────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT || '4001', 10)

server.listen(PORT, '0.0.0.0', () => {
  console.log('')
  console.log('┌────────────────────────────────────────────────┐')
  console.log('│   VTP Coalizão — Relay Server (Phase 7B)      │')
  console.log('├────────────────────────────────────────────────┤')
  console.log(`│   Port   : ${PORT}`)
  console.log('│   Health : GET /health')
  console.log('│   Room   : GET /api/room/:code')
  console.log('│   Mode   : stateless relay (no persistence)   │')
  console.log('└────────────────────────────────────────────────┘')
  console.log('')
})

process.on('SIGINT', () => {
  clearInterval(heartbeatInterval)
  console.log('\n[Relay] Shutting down...')
  server.close(() => process.exit(0))
})
