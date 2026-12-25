/**
 * playerHandlers.js — WebSocket message handlers for Player role
 *
 * Handles messages that originate from or target Players:
 *   - get_characters:   Pre-join character list request
 *   - join:             Player authenticates and joins the session
 *   - dice_roll:        Player rolled dice → relay to host and other players
 *   - token_move:       Player moved their token / updated stats → relay to host and players
 *   - combat_event:     Player combat resolution → relay to host and other players
 *   - notes_save:       Player saves session notes → disk + relay to host
 *   - ping:             Keepalive heartbeat
 */

import fs from 'fs'
import path from 'path'
import { randomUUID } from 'node:crypto'
import { log } from './serverLogger.js'
import { validatePlayerMessage } from '../../shared/schemas/wsMessages.js'
import {
  applyEntityChanges, applyPlayerDamage, checkHeroPassword, filterPlayerChanges,
  findEntityKey, findHero, ownsEntity, resolvePlayerAttack, viewGameState, viewMapState,
} from '../../shared/utils/sessionRules.js'

function toFileName(name) {
  const safe = name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60)
  return safe.replace(/^_+$/, '') || 'jogador'
}

/**
 * @param {object}   ctx              Shared server context
 * @param {string}   ctx.sessionCode  Current session code
 * @param {Map}      ctx.clients      Connected clients map
 * @param {Function} ctx.broadcastToRole  Broadcast helper
 * @param {object|null} ctx.cachedGameState  Cached game state
 * @param {object|null} ctx.cachedMapState   Cached map state
 * @param {string}   ctx.savesDir     Absolute path to saves directory
 * @param {string}   clientId         UUID of the sending client
 * @param {WebSocket} ws              WebSocket connection
 * @param {object}   msg              Parsed message
 * @returns {boolean} true if handled, false if not a player message
 */
export function handlePlayerMessage(ctx, clientId, ws, msg) {
  const client = ctx.clients.get(clientId)
  if (!client) return false

  const validation = validatePlayerMessage(msg)
  if (!validation.success) {
    const playerTypes = ['join', 'get_characters', 'dice_roll', 'token_move', 'attack_request', 'apply_damage', 'combat_event', 'notes_save', 'ping', 'resync_request', 'chat_message']
    if (playerTypes.includes(msg.type)) {
      log('warn', `[WS] Invalid player message payload for ${msg.type}: ${JSON.stringify(validation.error?.issues)}`)
      ws.send(JSON.stringify({ type: 'error', message: 'Payload de mensagem inválido.' }))
      return true
    }
    return false
  }

  switch (msg.type) {

    // ── Pre-join: Get available characters ───────────────────────────────────
    case 'get_characters': {
      if (msg.campaignCode !== ctx.sessionCode) {
        ws.send(JSON.stringify({ type: 'error', code: 'invalid_code', message: 'Código de campanha inválido.' }))
        return true
      }
      let characters = []
      if (ctx.cachedRoster && ctx.cachedRoster.length > 0) {
        characters = ctx.cachedRoster.map(c => ({
          id: c.id,
          name: c.name,
          classId: c.classId,
          level: c.level,
          avatar: c.avatar,
          hasPassword: Boolean(c.password && c.password.trim().length > 0),
        }))
      } else if (ctx.cachedGameState?.order) {
        characters = ctx.cachedGameState.order.map(e => ({
          id: e.id || e.tableId,
          name: e.name,
          hasPassword: false,
        }))
      }
      ws.send(JSON.stringify({ type: 'character_list', characters }))
      return true
    }

    // ── Player joins the session ─────────────────────────────────────────────
    case 'join': {
      if (msg.campaignCode !== ctx.sessionCode) {
        ws.send(JSON.stringify({ type: 'error', code: 'invalid_code', message: 'Código de campanha inválido.' }))
        return true
      }
      if (!msg.playerName?.trim()) {
        ws.send(JSON.stringify({ type: 'error', message: 'Nome do jogador obrigatório.' }))
        return true
      }

      const playerName = msg.playerName.trim()
      const players = [...ctx.clients.entries()].filter(([, c]) => c.role === 'player')
      const previous = msg.resumeToken
        ? players.find(([, c]) => c.resumeToken === msg.resumeToken)
        : null
      const others = players.filter(([cid]) => cid !== previous?.[0] && cid !== clientId)

      if (others.length >= 8) {
        ws.send(JSON.stringify({ type: 'error', code: 'room_full', message: 'Sala cheia (máximo 8 jogadores).' }))
        return true
      }

      const hostOnline = [...ctx.clients.values()].some(c => c.role === 'host')
      if (!hostOnline && !ctx.cachedRoster?.length) {
        ws.send(JSON.stringify({ type: 'error', code: 'host_offline', message: 'O Mestre ainda não está conectado. Tente novamente em alguns segundos.' }))
        return true
      }

      const hero = findHero(ctx.cachedRoster, ctx.cachedGameState, { characterId: msg.characterId, playerName })
      if (hero && !checkHeroPassword(hero, msg.characterPassword)) {
        log('warn', `[WS] Password mismatch for character ${playerName} from client ${clientId}`)
        ws.send(JSON.stringify({ type: 'error', code: 'wrong_password', message: 'Senha incorreta para este personagem.' }))
        return true
      }

      const characterId = hero?.id ?? null
      const alreadyOnline = others.some(([, c]) =>
        c.playerName.toLowerCase() === playerName.toLowerCase() ||
        (characterId != null && String(c.characterId) === String(characterId))
      )
      if (alreadyOnline) {
        log('warn', `[WS] Rejected duplicate join for character ${playerName}`)
        ws.send(JSON.stringify({ type: 'error', code: 'already_online', message: 'Este personagem já está conectado na sessão.' }))
        return true
      }

      const playerId = previous?.[1].playerId || client.playerId || randomUUID()
      if (previous && previous[0] !== clientId) {
        ctx.clients.delete(previous[0])
        previous[1].ws.close()
      }
      client.role = 'player'
      client.playerName = playerName
      client.playerId = playerId
      client.characterId = characterId
      client.resumeToken = randomUUID()
      log('info', `[WS] Player authenticated & connected: ${playerName} (${playerId})`)

      ws.send(JSON.stringify({
        type: 'welcome',
        playerId,
        playerName,
        characterId,
        resumeToken: client.resumeToken,
        gameState: viewGameState(ctx.cachedGameState, characterId),
        mapState: viewMapState(ctx.cachedMapState),
        quests: ctx.cachedQuests || [],
      }))

      // Notify host
      ctx.broadcastToRole('host', {
        type: 'player_joined',
        playerName: client.playerName,
        playerId,
      })
      return true
    }

    // ── Player events → relay to host and other players ──────────────────────
    case 'dice_roll':
    case 'combat_event': {
      if (client.role !== 'player') {
        log('warn', `[WS] Rejected ${msg.type} from non-player client ${clientId}`)
        return true
      }
      ctx.broadcastToRole('host', {
        type: msg.type,
        data: msg.data,
        from: client.playerName,
        playerId: client.playerId,
      })
      for (const [cid, c] of ctx.clients.entries()) {
        if (c.role === 'player' && cid !== clientId && c.ws?.readyState === 1) {
          c.ws.send(JSON.stringify({
            type: msg.type,
            data: msg.data,
            from: client.playerName,
            playerId: client.playerId,
          }))
        }
      }
      return true
    }

    case 'token_move': {
      if (client.role !== 'player') {
        log('warn', `[WS] Rejected ${msg.type} from non-player client ${clientId}`)
        return true
      }
      const requestedId = msg.data?.id ?? msg.data?.entityId
      const key = findEntityKey(ctx.cachedGameState, requestedId)
      const entity = ctx.cachedGameState?.entityMap?.[key]
      if (!ownsEntity(client.characterId, entity)) {
        log('warn', `[WS] Rejected token_move from ${client.playerName} on ${requestedId}`)
        ws.send(JSON.stringify({ type: 'error', code: 'not_owner', message: 'Você só pode alterar o seu personagem.' }))
        return true
      }
      const changes = filterPlayerChanges(msg.data.changes ?? { mapX: msg.data.x, mapY: msg.data.y }, entity)
      if (Object.keys(changes).length === 0) return true

      const updated = applyEntityChanges(ctx.cachedGameState, key, changes)
      const id = updated.entity.tableId ?? updated.entity.id
      ctx.broadcastToRole('host', {
        type: 'token_move',
        data: { id, changes },
        from: client.playerName,
        playerId: client.playerId,
      })
      ctx.sendEntityChanges(updated, changes, clientId)
      return true
    }

    case 'attack_request': {
      if (client.role !== 'player') return true
      const result = resolvePlayerAttack({
        gameState: ctx.cachedGameState,
        characterId: client.characterId,
        playerName: client.playerName,
        ...msg.data,
      })
      if (!result) {
        ws.send(JSON.stringify({ type: 'error', code: 'invalid_attack', message: 'Ataque inválido: confira o alvo e se o seu personagem está consciente.' }))
        return true
      }
      const event = { type: 'combat_event', data: result, from: client.playerName, playerId: client.playerId }
      ctx.broadcastToRole('host', event)
      ctx.sendToPlayers(c => (c === client ? { type: 'attack_result', data: result } : event))
      return true
    }

    case 'apply_damage': {
      if (client.role !== 'player') return true
      const result = applyPlayerDamage({
        gameState: ctx.cachedGameState,
        characterId: client.characterId,
        playerName: client.playerName,
        ...msg.data,
      })
      if (!result) return true
      const entity = ctx.cachedGameState.entityMap[result.key]
      ctx.broadcastToRole('host', {
        type: 'token_move',
        data: { id: entity.tableId ?? entity.id, changes: result.changes },
        from: client.playerName,
        playerId: client.playerId,
      })
      ctx.sendEntityChanges({ key: result.key, entity }, result.changes)
      const notice = { type: 'chat_message', sender: client.playerName, text: result.text, isWhisper: false, timestamp: new Date().toISOString() }
      ctx.broadcastToRole('host', notice)
      ctx.broadcastToRole('player', notice)
      return true
    }

    case 'map_ping': {
      if (client.role !== 'player') return true
      const pingData = { ...msg.data, author: client.playerName || 'Jogador' }
      ctx.broadcastToRole('host', { type: 'map_ping', data: pingData })
      // Also send to other players
      for (const [cid, c] of ctx.clients.entries()) {
        if (c.role === 'player' && cid !== clientId && c.ws.readyState === 1) {
          c.ws.send(JSON.stringify({ type: 'map_ping', data: pingData }))
        }
      }
      return true
    }

    // ── WebRTC Voice Signal Relay ─────────────────────────────────────────────
    case 'voice_signal': {
      if (client.role !== 'player') return true;
      const voiceData = { ...msg.data, sender: client.playerName || 'Jogador' };
      // Broadcast to host
      ctx.broadcastToRole('host', { type: 'voice_signal', data: voiceData });
      // Broadcast to other players
      for (const [cid, c] of ctx.clients.entries()) {
        if (c.role === 'player' && cid !== clientId && c.ws.readyState === 1) {
          c.ws.send(JSON.stringify({ type: 'voice_signal', data: voiceData }));
        }
      }
      return true;
    }

    // ── Notes: save to disk + relay to host ──────────────────────────────────
    case 'notes_save': {
      if (client.role !== 'player') return true
      const name  = client.playerName || 'desconhecido'
      const code  = ctx.sessionCode
      const notes = msg.notes ?? ''
      try {
        const dir = path.join(ctx.savesDir, code)
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(
          path.join(dir, `${toFileName(name)}_notes.json`),
          JSON.stringify({
            playerName: name,
            sessionCode: code,
            notes,
            savedAt: new Date().toISOString(),
          }, null, 2)
        )
        log('info', `[Server] Saved notes for ${name}`)
      } catch (e) {
        log('error', `[Server] Error saving player notes: ${e.message}`)
      }
      ctx.broadcastToRole('host', { type: 'notes_received', playerName: name, notes })
      return true
    }

    // ── Chat Messages ─────────────────────────────────────────────────────────
    case 'chat_message': {
      if (client.role !== 'player') return true;
      const text = msg.text || msg.data?.text || '';
      const sender = client.playerName || msg.sender || 'Jogador';
      const target = msg.target || msg.data?.target;
      const isWhisper = Boolean(msg.isWhisper || msg.data?.isWhisper);
      const normalizedMsg = { type: 'chat_message', sender, text, target, isWhisper, timestamp: msg.timestamp || new Date().toISOString() };
      const out = JSON.stringify(normalizedMsg);

      if (isWhisper && target) {
        let targetClient = null;
        for (const c of ctx.clients.values()) {
          if (c.playerName === target || c.role === target || (target === 'Mestre' && c.role === 'host')) {
            targetClient = c;
            break;
          }
        }
        if (targetClient && targetClient.ws.readyState === 1) {
          targetClient.ws.send(out);
        }
        if (ws.readyState === 1 && targetClient?.ws !== ws) {
          ws.send(out);
        }
      } else {
        for (const c of ctx.clients.values()) {
          if (c.ws && c.ws.readyState === 1) c.ws.send(out);
        }
      }
      return true;
    }

    // ── Keepalive ────────────────────────────────────────────────────────────
    case 'ping': {
      ws.send(JSON.stringify({ type: 'pong' }))
      return true
    }

    // ── Resync ───────────────────────────────────────────────────────────────
    case 'resync_request': {
      if (client.role !== 'player') return true
      log('info', `[WS] Player ${client.playerName} requesting resync`)
      ws.send(JSON.stringify({
        type: 'resync',
        gameState: viewGameState(ctx.cachedGameState, client.characterId),
        mapState: viewMapState(ctx.cachedMapState),
        quests: ctx.cachedQuests || [],
        stateVersion: ctx.stateVersion || 0,
      }))
      return true
    }

    default:
      return false
  }
}
