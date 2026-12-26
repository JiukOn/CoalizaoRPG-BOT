import express from 'express'
import { z } from 'zod'
import type { Access } from './access.ts'
import { isLocalRequest, originOf } from './localAccess.ts'
import { log } from './log.ts'

const MAX_REPORTS = 50

const reportsSchema = z.object({
  code: z.string().optional(),
  errors: z.array(z.object({
    message: z.string().max(4000),
    stack: z.string().max(8000).nullish(),
    source: z.string().max(1000).nullish(),
    timestamp: z.string().max(40),
  })).min(1).max(MAX_REPORTS),
})

export function createErrorReports({ access, code }: { access: Access, code: () => string }) {
  const routes = express.Router()
  routes.post('/', (req, res) => {
    const reports = reportsSchema.safeParse(req.body)
    if (!reports.success) return res.status(400).json({ error: 'Registro inválido.' })
    if (!isLocalRequest(req)) {
      const verdict = access.tryCode(originOf(req), reports.data.code === code())
      if (verdict !== 'ok') return res.status(verdict === 'blocked' ? 429 : 403).json({ error: 'Só quem está na mesa pode registrar erros.' })
    }
    for (const { message, stack, source, timestamp } of reports.data.errors) {
      log('error', [`[Navegador] ${message}`, stack, source, timestamp].filter(Boolean).join('\n  '))
    }
    return res.json({ success: true })
  })
  return routes
}
