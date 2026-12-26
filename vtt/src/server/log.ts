import { appendFile, appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

type Level = 'info' | 'warn' | 'error'

let folder: string | null = null

export function openLog(path: string) {
  mkdirSync(path, { recursive: true })
  folder = path
}

const fileOf = (path: string, now: string) => join(path, `${now.slice(0, 10)}_server.txt`)
const toLine = (now: string, level: string, message: string) => `[${now}] [${level.toUpperCase()}] ${message}\n`

export function log(level: Level, message: string) {
  console[level](message)
  if (!folder) return
  const now = new Date().toISOString()
  appendFile(fileOf(folder, now), toLine(now, level, message), error => {
    if (error) console.warn(`Não consegui escrever no registro: ${error.message}`)
  })
}

export function logFatal(error: Error) {
  const now = new Date().toISOString()
  const message = error.stack ?? error.message
  console.error(message)
  if (folder) appendFileSync(fileOf(folder, now), toLine(now, 'fatal', message))
}

export const describeError = (error: unknown) => (error instanceof Error ? error.stack ?? error.message : String(error))
