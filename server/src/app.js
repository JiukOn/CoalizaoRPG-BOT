/* global process */
/**
 * VTP Coalizão — Local Server (Phase 7A, refactored v8.0)
 * Node.js + Express + WebSocket for player connections via LAN/VPN
 *
 * Architecture:
 *   - masterHandlers.js  — WS handlers for Master (host) messages
 *   - playerHandlers.js  — WS handlers for Player messages
 *   - serverLogger.js    — Persistent logging to logs/error/
 *   - autoSave.js        — Session auto-save heartbeat
 *   - sessionManager.js  — Code generation + IP detection
 *
 * Uso:
 *   npm run server          — inicia em modo produção
 *   npm run server:dev      — inicia com hot-reload (node --watch)
 *
 * Portas:
 *   HTTP/WS: 3001 (default) — configurável via env PORT
 *   Frontend (Vite dev): 5173 — rodando separadamente
 */

import express from 'express'
import http from 'http'
import { WebSocketServer } from 'ws'
import { fileURLToPath } from 'url'
import path from 'path'
import fs from 'fs'
import { randomUUID } from 'node:crypto'
import { generateCode, getLocalIPs } from './sessionManager.js'
import { initServerLogger, log } from './serverLogger.js'
import { handleMasterMessage } from './masterHandlers.js'
import { handlePlayerMessage } from './playerHandlers.js'
import { isLocalRequest, requireLocal } from './localAccess.js'
import { createCampaignRoutes } from '../../src/server/campaignRoutes.ts'
import { createEngineRoutes } from '../../src/server/engineRoutes.ts'
import { loadCatalog } from '../../src/server/catalog.ts'
import { answerMapImage } from '../../src/server/mapImage.ts'
import { createPlayerNotes } from '../../src/server/playerNotes.ts'
import { createPlayerSync } from '../../src/server/playerSync.ts'
import { initAutoSave, saveSnapshot } from './autoSave.js'

// ── Paths ─────────────────────────────────────────────────────────────────────
const __filename = fileURLToPath(import.meta.url)
const __dirname  = path.dirname(__filename)
// server lives at host/server/ → go up two levels to reach project root
const ROOT_DIR   = path.join(__dirname, '../..')
const DIST_DIR   = path.join(ROOT_DIR, 'dist')
// Player saves now go to database/saves/ per architectural plan
const SAVES_DIR  = path.join(ROOT_DIR, 'database', 'saves')
const DATA_DIR   = process.env.VTT_DATA_DIR || path.join(ROOT_DIR, 'data')
const LOGS_DIR   = path.join(ROOT_DIR, 'docs', 'logs')

// ── Initialize logger first (captures all console output) ─────────────────────
initServerLogger(ROOT_DIR)

// ── Create directories ────────────────────────────────────────────────────────
fs.mkdirSync(SAVES_DIR, { recursive: true })
fs.mkdirSync(LOGS_DIR, { recursive: true })

// ── Initialize auto-save ──────────────────────────────────────────────────────
initAutoSave(ROOT_DIR)

// ── Environment & Config ──────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || '3001', 10)
const MASTER_PASSWORD = process.env.MASTER_PASSWORD || (() => {
  const argIdx = process.argv.indexOf('--master-password')
  if (argIdx !== -1 && process.argv[argIdx + 1]) {
    return process.argv[argIdx + 1]
  }
  return null
})()

// ── Server setup ──────────────────────────────────────────────────────────────
const app    = express()
const server = http.createServer(app)
const wss    = new WebSocketServer({ server, maxPayload: 100 * 1024 * 1024 })

app.use('/api/campaign', createCampaignRoutes(DATA_DIR, MASTER_PASSWORD))
app.use(express.json({ limit: '1mb' }))

// Serve static frontend (production build)
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR))
  app.get(/^(?!\/api).*/, (_req, res) =>
    res.sendFile(path.join(DIST_DIR, 'index.html'))
  )
}

// ── Session state ─────────────────────────────────────────────────────────────
let sessionCode = generateCode()

// clientId → { ws, role: 'host'|'player'|'unknown', playerName?, playerId? }
const clients = new Map()

// Shared game state relayed from host to players on join
let cachedGameState = null  // { order, round, entityMap }
let cachedMapState  = null  // { imageData, gridConfig, revealedCells, wallSegments... }
let cachedRoster    = []    // [{ id, name, classId, level, avatar, hasPassword, password }]
let cachedQuests    = []    // [{ id, title, description, status, xp, reward }]
let stateVersion    = 0     // Incremented on every state update

// ── REST endpoints ────────────────────────────────────────────────────────────

app.get('/api/status', (req, res) => {
  const players = [...clients.values()]
    .filter(c => c.role === 'player')
    .map(c => ({ name: c.playerName, id: c.playerId }))

  res.json({
    online: true,
    ...(isLocalRequest(req) ? { sessionCode } : {}),
    playerCount: players.length,
    players,
    ips: getLocalIPs().map(n => n.address),
  })
})

function restoreSessionCode(code) {
  if (!/^[A-Z0-9]{6}$/.test(code || '') || code === sessionCode) return
  if ([...clients.values()].some(c => c.role === 'player')) return
  sessionCode = code
  log('info', `[Server] Session code restored: ${sessionCode}`)
}

function renewSessionCode() {
  sessionCode = generateCode()
  broadcastToRole('host', { type: 'code_changed', sessionCode })
  log('info', `[Server] New session code generated: ${sessionCode}`)
}

app.post('/api/new-code', requireLocal, (_req, res) => {
  renewSessionCode()
  res.json({ sessionCode })
})

// ── Error log endpoint (receives frontend errors) ─────────────────────────────
app.post('/api/save-error-log', (req, res) => {
  let body = req.body
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch { body = {} }
  }
  const errors = body?.errors
  if (!Array.isArray(errors) || errors.length === 0) {
    return res.status(400).json({ error: 'Missing or empty errors array' })
  }

  try {
    for (const entry of errors) {
      const msg = `[FRONTEND ${entry.level || 'error'}] ${entry.message || 'Unknown error'}` +
        (entry.stack ? `\n  Stack: ${entry.stack}` : '') +
        (entry.source ? `\n  Source: ${entry.source}` : '') +
        (entry.timestamp ? `\n  At: ${entry.timestamp}` : '')
      log('error', msg)
    }
    res.json({ success: true, saved: errors.length })
  } catch (e) {
    log('error', `[Server] Error saving frontend error log: ${e.message}`)
    res.status(500).json({ error: e.message })
  }
})

app.use('/api/engine', createEngineRoutes(ROOT_DIR, DATA_DIR))

// ── WebSocket ─────────────────────────────────────────────────────────────────

const heartbeat = setInterval(() => {
  for (const { ws } of clients.values()) {
    if (!ws.isAlive) {
      ws.terminate()
      continue
    }
    ws.isAlive = false
    ws.ping()
  }
}, 30_000)
wss.on('close', () => clearInterval(heartbeat))

wss.on('connection', (ws, req) => {
  const clientId = randomUUID()
  ws.isAlive = true
  ws.on('pong', () => { ws.isAlive = true })
  clients.set(clientId, { ws, role: 'unknown', isLocal: isLocalRequest(req) })
  log('debug', `[WS] New connection: ${clientId}`)

  ws.on('message', (raw) => {
    let msg
    try { msg = JSON.parse(raw) } catch { return }
    handleMessage(clientId, ws, msg)
  })

  ws.on('close', () => {
    const client = clients.get(clientId)
    if (client?.role === 'player') {
      log('info', `[WS] Player disconnected: ${client.playerName}`)
      broadcastToRole('host', { type: 'player_left', playerName: client.playerName, playerId: client.playerId })
    } else if (client?.role === 'host') {
      log('info', '[WS] Host disconnected')
    }
    clients.delete(clientId)
  })

  ws.on('error', (err) => {
    log('error', `[WS] Client ${clientId} error: ${err.message}`)
  })
})

function authorizeHost(client, password) {
  if (MASTER_PASSWORD) return password === MASTER_PASSWORD ? null : 'Senha do Mestre incorreta.'
  if (client.isLocal) return null
  return 'Para conectar o Mestre por outra máquina, inicie o servidor com MASTER_PASSWORD.'
}

function sendToPlayers(buildPayload, exceptId = null) {
  for (const [cid, client] of clients.entries()) {
    if (client.role !== 'player' || cid === exceptId || client.ws.readyState !== 1) continue
    client.ws.send(JSON.stringify(buildPayload(client)))
  }
}

const catalog = loadCatalog()
const playerNotes = createPlayerNotes(path.join(DATA_DIR, 'anotacoes'), SAVES_DIR)

const sync = createPlayerSync({
  players: () => [...clients.values()].filter(client => client.role === 'player'),
  gameState: () => cachedGameState,
  mapState: () => cachedMapState,
})

app.get('/api/map-image/:id', answerMapImage(sync.findImage))

// ── Shared context for handlers ───────────────────────────────────────────────

function getHandlerContext() {
  return {
    sessionCode,
    getSessionCode: () => sessionCode,
    restoreSessionCode,
    clients,
    broadcastToRole,
    cachedGameState,
    cachedMapState,
    cachedRoster,
    cachedQuests,
    stateVersion,
    port: PORT,
    getLocalIPs,
    authorizeHost,
    renewSessionCode,
    sendToPlayers,
    sync,
    catalog,
    getStateVersion: () => stateVersion,
    playerNotes,
    setCachedGameState: (data) => { cachedGameState = data; stateVersion++ },
    setCachedMapState:  (data) => { cachedMapState = data; stateVersion++ },
    setCachedRoster:    (roster) => { cachedRoster = roster },
    setCachedQuests:    (quests) => { cachedQuests = quests },
    saveAutoSnapshot:   (data) => { saveSnapshot(data) },
  }
}

function handleMessage(clientId, ws, msg) {
  const client = clients.get(clientId)
  if (!client) return

  // ── Role validation: reject typed messages from wrong role ────────────────
  // Messages that declare a role must match the client's established role
  if (msg.role && client.role !== 'unknown' && msg.role !== client.role) {
    log('warn', `[WS] Role mismatch: client ${clientId} is ${client.role} but msg declares ${msg.role}`)
    ws.send(JSON.stringify({ type: 'error', message: 'Role mismatch — ação não autorizada.' }))
    return
  }

  const ctx = getHandlerContext()

  // Try master handlers first, then player handlers
  if (handleMasterMessage(ctx, clientId, ws, msg)) return
  if (handlePlayerMessage(ctx, clientId, ws, msg)) return

  log('warn', `[WS] Unknown message type: ${msg.type}`)
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function broadcastToRole(role, payload) {
  const data = JSON.stringify(payload)
  for (const client of clients.values()) {
    if (client.role === role && client.ws.readyState === 1 /* OPEN */) {
      try {
        client.ws.send(data)
      } catch (err) {
        log('warn', `[WS] Failed to send to ${client.role}: ${err.message}`)
      }
    }
  }
}

// ── Start ─────────────────────────────────────────────────────────────────────

wss.once('error', (err) => {
  const message = err.code === 'EADDRINUSE'
    ? `A porta ${PORT} já está em uso. Feche o outro VTT aberto ou escolha outra porta com PORT.`
    : `O servidor não conseguiu iniciar: ${err.message}`
  log('error', `[Server] ${message}`)
  process.exit(1)
})

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLocalIPs()
  console.log('')
  console.log('┌────────────────────────────────────────────────┐')
  console.log('│   VTP Coalizão — Local Server v8.0             │')
  console.log('├────────────────────────────────────────────────┤')
  console.log(`│   Port      : ${PORT}`)
  console.log(`│   Code      : ${sessionCode}`)
  console.log(`│   Auth      : ${MASTER_PASSWORD ? 'Enabled' : 'Disabled'}`)
  console.log('│   Network IPs:')
  if (ips.length === 0) {
    console.log('│     (no network interface detected)')
  } else {
    ips.forEach(n => console.log(`│     ${n.iface}: http://${n.address}:${PORT}`))
  }
  console.log('├────────────────────────────────────────────────┤')
  console.log(`│   Saves     : ${SAVES_DIR}`)
  console.log(`│   Logs      : ${LOGS_DIR}`)
  console.log('├────────────────────────────────────────────────┤')
  console.log('│   Host:    http://localhost:5173               │')
  console.log(`│   Player:  http://{ip}:${PORT}/#/player        │`)
  console.log('└────────────────────────────────────────────────┘')
  console.log('')
})

// Global exception resilience handlers (prevent server crash)
process.on('uncaughtException', (err) => {
  log('error', `[Server:UncaughtException] ${err.message}\n${err.stack}`)
})

process.on('unhandledRejection', (reason) => {
  log('error', `[Server:UnhandledRejection] ${reason?.message || reason}`)
})

// Graceful shutdown
process.on('SIGINT', () => {
  log('info', '[Server] Shutting down...')
  console.log('\n[Server] Shutting down...')
  server.close(() => process.exit(0))
})
