import { join } from 'node:path'
import express from 'express'
import type { Response } from 'express'
import type { ZodType } from 'zod'
import { requireLocal } from '../../server/src/localAccess.js'
import { getLocalIPs } from '../../server/src/sessionManager.js'
import { createBackups } from './backups.ts'
import { CombatEntrySchema, DiceEntrySchema, openSessionLog } from './sessionLog.ts'

const PUBLIC_IP_SERVICE = 'https://api.ipify.org?format=json'

async function findPublicIp(): Promise<string | null> {
  try {
    const response = await fetch(PUBLIC_IP_SERVICE, { signal: AbortSignal.timeout(1500) })
    const { ip } = await response.json() as { ip?: string }
    return ip ?? null
  } catch {
    return null
  }
}

function record<T>(schema: ZodType<T>, body: unknown, res: Response, save: (entry: T) => void) {
  const entry = schema.safeParse(body)
  if (!entry.success) return res.status(400).json({ error: 'Registro inválido.' })
  save(entry.data)
  return res.json({ success: true })
}

export function createEngineRoutes(root: string) {
  const log = openSessionLog(
    process.env.VTT_DB_PATH || join(root, 'data', 'sessoes.db'),
    join(root, 'database', 'coalizao.db'),
  )
  const backups = createBackups(root)
  const routes = express.Router()

  routes.post('/db/log-combat', (req, res) => { record(CombatEntrySchema, req.body, res, log.logCombat) })
  routes.post('/db/log-dice', (req, res) => { record(DiceEntrySchema, req.body, res, log.logDice) })
  routes.get('/db/stats/:code', (req, res) => { res.json(log.stats(req.params.code)) })

  routes.get('/storage/backups', requireLocal, (_req, res) => { res.json(backups.list()) })
  routes.post('/storage/backup', requireLocal, (req, res) => {
    const name = req.body?.campaign_name
    res.json(backups.create(typeof name === 'string' ? name : undefined))
  })

  routes.get('/tunnel/status', requireLocal, async (_req, res) => {
    const addresses = getLocalIPs().map(net => net.address)
    res.json({ local_ip: addresses[0] ?? '127.0.0.1', all_local_ips: addresses, public_ip: await findPublicIp() })
  })

  return routes
}
