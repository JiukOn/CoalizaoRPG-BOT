import { join } from 'node:path'
import express from 'express'
import type { Response } from 'express'
import type { ZodType } from 'zod'
import type { Access } from './access.ts'
import { requireLocal } from './localAccess.ts'
import { createBackups } from './backups.ts'
import { CombatEntrySchema, DiceEntrySchema, openSessionLog } from './sessionLog.ts'

function record<T>(schema: ZodType<T>, body: unknown, res: Response, save: (entry: T) => void) {
  const entry = schema.safeParse(body)
  if (!entry.success) return res.status(400).json({ error: 'Registro inválido.' })
  save(entry.data)
  return res.json({ success: true })
}

export function createEngineRoutes(root: string, dataFolder: string, access: Access) {
  const log = openSessionLog(join(dataFolder, 'sessoes.db'), join(root, 'database', 'coalizao.db'))
  const backups = createBackups(root)
  const routes = express.Router()

  routes.use('/db', access.requireMaster)
  routes.post('/db/log-combat', (req, res) => { record(CombatEntrySchema, req.body, res, log.logCombat) })
  routes.post('/db/log-dice', (req, res) => { record(DiceEntrySchema, req.body, res, log.logDice) })
  routes.get('/db/stats/:code', (req, res) => { res.json(log.stats(req.params.code)) })

  routes.get('/storage/backups', requireLocal, (_req, res) => { res.json(backups.list()) })
  routes.post('/storage/backup', requireLocal, (req, res) => {
    const name = req.body?.campaign_name
    res.json(backups.create(typeof name === 'string' ? name : undefined))
  })

  return routes
}
