import express from 'express'
import type { NextFunction, Request, Response } from 'express'
import { isLocalRequest } from '../../server/src/localAccess.js'
import { campaignBackupSchema, campaignChangesSchema, replaceCampaignSchema } from '../protocol/campaign.ts'
import { CampaignConflict, openCampaignStore } from './campaignStore.ts'

const MAX_CAMPAIGN = '500mb'

export function createCampaignRoutes(folder: string, masterPassword: string | null) {
  const store = openCampaignStore(folder)
  const routes = express.Router()

  routes.use((req, res, next) => {
    const knowsPassword = masterPassword !== null && req.headers['x-master-password'] === encodeURIComponent(masterPassword)
    if (isLocalRequest(req) || knowsPassword) return next()
    return res.status(403).json({ error: 'Só o Mestre pode abrir a campanha.' })
  })
  routes.use(express.json({ limit: MAX_CAMPAIGN }))

  routes.get('/token', (_req, res) => { res.json({ token: store.token() }) })
  routes.get('/', (_req, res) => { res.json({ token: store.token(), backup: store.read() }) })

  routes.put('/', (req, res) => {
    const { base, backup } = replaceCampaignSchema.parse(req.body)
    res.json({ token: store.replace(base, backup) })
  })

  routes.patch('/', (req, res) => {
    res.json({ token: store.change(campaignChangesSchema.parse(req.body)) })
  })

  routes.post('/copies', (req, res) => {
    store.keepCopy(campaignBackupSchema.parse(req.body), 'navegador')
    res.json({ success: true })
  })

  routes.use((error: Error, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error)
    if (error instanceof CampaignConflict) return res.status(409).json({ token: store.token() })
    if (error.name === 'ZodError') return res.status(400).json({ error: 'Campanha em formato inválido.' })
    console.error('[Campanha]', error)
    return res.status(500).json({ error: 'Não consegui gravar a campanha.' })
  })

  return routes
}
