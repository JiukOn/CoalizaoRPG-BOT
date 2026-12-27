import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { promisify } from 'node:util'
import { createGzip, gunzip } from 'node:zlib'
import express from 'express'
import type { NextFunction, Request, Response } from 'express'
import { campaignBackupSchema } from '../protocol/campaign.ts'
import type { openCampaignStore } from './campaignStore.ts'
import { describeError, log } from './log.ts'

const PASS_MS = 2 * 60_000
const MAX_UPLOAD = '300mb'
const MAX_CAMPAIGN = 500 * 1024 * 1024
const PIECE = 64 * 1024
const PIECE_MS = 125

const unzip = promisify(gunzip)

export type CampaignCopies = ReturnType<typeof createCampaignCopies>

interface Setup {
  store: Pick<ReturnType<typeof openCampaignStore>, 'token' | 'read'>
  folder: string
  now?: () => number
  pieceMs?: number
}

function* cut(buffer: Buffer) {
  for (let start = 0; start < buffer.length; start += PIECE) yield buffer.subarray(start, start + PIECE)
}

function slowDown(pieceMs: number) {
  return new Transform({
    async transform(chunk: Buffer, _encoding, done) {
      for (const piece of cut(chunk)) {
        this.push(piece)
        await wait(pieceMs * piece.length / PIECE)
      }
      done()
    },
  })
}

export function createCampaignCopies({ store, folder, now = Date.now, pieceMs = PIECE_MS }: Setup) {
  const passes = new Map<string, number>()
  const routes = express.Router()

  const requirePass = (req: Request, res: Response, next: NextFunction) => {
    const pass = /^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1] ?? ''
    const until = passes.get(pass) ?? 0
    passes.delete(pass)
    if (until > now()) return next()
    res.status(403).json({ error: 'Senha da cópia inválida ou vencida.' })
  }

  routes.use(requirePass)

  routes.get('/', async (_req, res) => {
    const backup = store.read()
    if (!backup) return res.status(404).json({ error: 'Ainda não há campanha para copiar.' })
    res.type('application/gzip')
    await pipeline(Readable.from(cut(Buffer.from(JSON.stringify(backup)))), createGzip(), slowDown(pieceMs), res)
  })

  routes.put('/', express.raw({ type: 'application/gzip', limit: MAX_UPLOAD }), async (req, res) => {
    const text = await unzip(req.body as Buffer, { maxOutputLength: MAX_CAMPAIGN })
    campaignBackupSchema.parse(JSON.parse(text.toString('utf8')))
    const copies = join(folder, 'copias')
    mkdirSync(copies, { recursive: true })
    const file = `da-nuvem_${new Date(now()).toISOString().replace(/\D/g, '').slice(0, 14)}.coalizao`
    writeFileSync(join(copies, file), text, { flush: true })
    log('info', `Uma cópia da campanha chegou da nuvem: ${file}`)
    res.json({ file })
  })

  routes.use((error: Error, _req: Request, res: Response, next: NextFunction) => {
    log('warn', `Cópia da campanha: ${describeError(error)}`)
    if (res.headersSent) return next(error)
    res.status(400).json({ error: 'Não consegui copiar a campanha.' })
  })

  return {
    routes,
    version: () => store.token(),
    issuePass(): string {
      for (const [pass, until] of passes) if (until <= now()) passes.delete(pass)
      const pass = randomBytes(24).toString('base64url')
      passes.set(pass, now() + PASS_MS)
      return pass
    },
  }
}
