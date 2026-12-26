import express from 'express'
import { z } from 'zod'
import { log } from './log.ts'

const MAX_REPORTS = 50

const reportsSchema = z.object({
  errors: z.array(z.object({
    message: z.string().max(4000),
    stack: z.string().max(8000).nullish(),
    source: z.string().max(1000).nullish(),
    timestamp: z.string().max(40),
  })).min(1).max(MAX_REPORTS),
})

export function createErrorReports() {
  const routes = express.Router()
  routes.post('/', (req, res) => {
    const reports = reportsSchema.safeParse(req.body)
    if (!reports.success) return res.status(400).json({ error: 'Registro inválido.' })
    for (const { message, stack, source, timestamp } of reports.data.errors) {
      log('error', [`[Navegador] ${message}`, stack, source, timestamp].filter(Boolean).join('\n  '))
    }
    return res.json({ success: true })
  })
  return routes
}
