import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))
export const DATA = process.env.VTT_DATA_DIR || join(ROOT, 'data')
export const LOGS = join(ROOT, 'logs', 'error')
export const TUNNEL = join(DATA, 'tunel')
export const PAIRING = join(DATA, 'discord.json')
export const LOGINS = join(DATA, 'logins.json')
