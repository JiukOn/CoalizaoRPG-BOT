import { existsSync } from 'node:fs'
import http from 'node:http'
import { join } from 'node:path'
import compression from 'compression'
import express from 'express'
import { createAccess } from './access.ts'
import { createCampaignCopies } from './campaignCopies.ts'
import { createCampaignRoutes } from './campaignRoutes.ts'
import { openCampaignStore } from './campaignStore.ts'
import { loadCatalog } from './catalog.ts'
import { acceptConnections } from './connections.ts'
import { createEngineRoutes } from './engineRoutes.ts'
import { createDiscord } from './discord.ts'
import { createErrorReports } from './errorReports.ts'
import { createInternet } from './internet.ts'
import { linkInternet } from './internetLink.ts'
import { isLocalRequest, listLocalAddresses } from './localAccess.ts'
import { describeError, log, logFatal, openLog } from './log.ts'
import { createLogins } from './logins.ts'
import { DATA, LOGINS, LOGS, PAIRING, ROOT, TUNNEL } from './paths.ts'
import { answerPicture } from './pictures.ts'
import { createPlayerNotes } from './playerNotes.ts'
import { createRoom } from './room.ts'
import { FATAL } from './supervisor.ts'

const PAGES = join(ROOT, 'dist')
const PORT = Number(process.env.PORT) || 3001
const MASTER_PASSWORD = process.env.MASTER_PASSWORD || null

openLog(LOGS)
process.on('uncaughtException', error => {
  logFatal(error)
  process.exit(1)
})
process.on('unhandledRejection', reason => log('error', describeError(reason)))

const access = createAccess(MASTER_PASSWORD)
const campaign = openCampaignStore(DATA)
const room = createRoom({
  access,
  logins: createLogins(LOGINS),
  copies: createCampaignCopies({ store: campaign, folder: DATA }),
  openInternet: onChange => (process.send ? linkInternet(onChange) : createInternet({ port: PORT, folder: TUNNEL, onChange })),
  openDiscord: onChange => createDiscord({ file: PAIRING, onChange }),
  catalog: loadCatalog(),
  notes: createPlayerNotes(join(DATA, 'anotacoes'), join(ROOT, 'database', 'saves')),
})

const app = express()
app.use('/api/campaign', createCampaignRoutes(campaign, access))
app.use('/api/campaign-copy', room.copies.routes)
app.use(express.json({ limit: '1mb' }))
app.use('/api/engine', createEngineRoutes(ROOT, DATA, access))
app.use('/api/save-error-log', createErrorReports({ access, code: () => room.code }))
app.get('/api/map-image/:id', answerPicture(room.pictures.find))
app.get('/api/status', (req, res) => {
  res.json({
    online: true,
    ...(isLocalRequest(req) ? { sessionCode: room.code } : {}),
    playerCount: room.players().length,
  })
})

if (existsSync(PAGES)) {
  app.use(compression())
  app.use(express.static(PAGES))
  app.get(/^(?!\/api).*/, (_req, res) => { res.sendFile(join(PAGES, 'index.html')) })
}

const server = http.createServer(app)
const sockets = acceptConnections(server, room)

sockets.once('error', (error: NodeJS.ErrnoException) => {
  log('error', error.code === 'EADDRINUSE'
    ? `A porta ${PORT} já está em uso. Feche o outro VTT aberto ou escolha outra porta com PORT.`
    : `O servidor não conseguiu iniciar: ${error.message}`)
  process.exit(FATAL)
})

server.listen(PORT, '0.0.0.0', () => {
  log('info', `Servidor na porta ${PORT}, senha do Mestre ${MASTER_PASSWORD ? 'ligada' : 'desligada'}.`)
  for (const address of listLocalAddresses()) console.log(`Na mesma rede: http://${address}:${PORT}`)
})

let isClosing = false

async function close() {
  if (isClosing) return
  isClosing = true
  log('info', 'Mesa fechada.')
  room.internet.close()
  for (const { ws } of room.clients) ws.terminate()
  await room.discord.close()
  server.close(() => process.exit(0))
  server.closeAllConnections()
}

process.on('SIGINT', () => { void close() })
process.on('SIGTERM', () => { void close() })
process.on('SIGHUP', () => { void close() })
process.once('disconnect', () => { void close() })
