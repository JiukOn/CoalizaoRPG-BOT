import type { Dexie } from 'dexie'
import { z } from 'zod'

const APP_ID = 'vtt-coalizao'
const FORMAT = 2
const CAMPAIGN_KEY = /^vt[tp][-_]/
const DEVICE_KEYS = new Set([
  'vtp-is-master',
  'vtp_serverPort',
  'vtp_relayUrl',
  'vtp_relayMode',
  'vtt_custom_server_url',
  'vtt_error_log',
])

const LEGACY_STORAGE_KEYS = {
  quests: 'vtt_campaign_quests',
  handouts: 'vtt_campaign_handouts',
  scenes: 'vtt_scenes',
  macros: 'vtt_player_macros',
}

const LEGACY_TABLES = [
  'campaigns', 'characters', 'npcs', 'creatures', 'abilities',
  'items', 'modifications', 'maps', 'encounters', 'sessionNotes',
]

const rows = z.array(z.record(z.string(), z.unknown()))

const backupSchema = z.object({
  app: z.literal(APP_ID),
  format: z.literal(FORMAT),
  exportedAt: z.string(),
  tables: z.record(z.string(), rows),
  storage: z.record(z.string(), z.string()),
})

export type CampaignBackup = z.infer<typeof backupSchema>

export interface ParsedBackup {
  backup: CampaignBackup
  complete: boolean
}

export function isCampaignKey(key: string): boolean {
  return CAMPAIGN_KEY.test(key) && !DEVICE_KEYS.has(key)
}

export function readCampaignStorage(storage: Storage): Record<string, string> {
  const entries: Record<string, string> = {}
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (key === null || !isCampaignKey(key)) continue
    entries[key] = storage.getItem(key) ?? ''
  }
  return entries
}

function writeCampaignStorage(storage: Storage, entries: Record<string, string>, replace: boolean) {
  if (replace) {
    for (const key of Object.keys(readCampaignStorage(storage))) storage.removeItem(key)
  }
  for (const [key, value] of Object.entries(entries)) {
    if (isCampaignKey(key)) storage.setItem(key, value)
  }
}

export async function createBackup(db: Dexie, storage: Storage): Promise<CampaignBackup> {
  const tables = await db.transaction('r', db.tables, async () => {
    const entries = await Promise.all(
      db.tables.map(async table => [table.name, await table.toArray()] as const),
    )
    return Object.fromEntries(entries)
  })
  return {
    app: APP_ID,
    format: FORMAT,
    exportedAt: new Date().toISOString(),
    tables,
    storage: readCampaignStorage(storage),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function convertLegacy(source: Record<string, unknown>, exportedAt: unknown): CampaignBackup {
  const tables: CampaignBackup['tables'] = {}
  for (const name of LEGACY_TABLES) {
    const list = source[name]
    if (!Array.isArray(list)) continue
    tables[name] = rows.parse(list.filter(Boolean))
  }
  const storage: Record<string, string> = {}
  for (const [name, key] of Object.entries(LEGACY_STORAGE_KEYS)) {
    const list = source[name]
    if (Array.isArray(list) && list.length > 0) storage[key] = JSON.stringify(list)
  }
  return {
    app: APP_ID,
    format: FORMAT,
    exportedAt: typeof exportedAt === 'string' ? exportedAt : '',
    tables,
    storage,
  }
}

export function parseBackup(text: string): ParsedBackup {
  let content: unknown
  try {
    content = JSON.parse(text)
  } catch {
    throw new Error('O arquivo está corrompido ou não é um backup.')
  }
  if (!isRecord(content)) throw new Error('O arquivo não é um backup do VTT.')

  if ('format' in content) {
    if (typeof content.format === 'number' && content.format > FORMAT) {
      throw new Error('Este backup foi criado por uma versão mais nova do VTT.')
    }
    const result = backupSchema.safeParse(content)
    if (!result.success) throw new Error('O backup está incompleto ou danificado.')
    return { backup: result.data, complete: true }
  }

  const isPackage = String(content.app).toLowerCase().replace(' ', '-') === APP_ID
  const legacy = isPackage && isRecord(content.data) ? content.data : content
  if (!isPackage && !(Array.isArray(content.campaigns) && Array.isArray(content.characters))) {
    throw new Error('O arquivo não é um backup do VTT.')
  }
  try {
    return { backup: convertLegacy(legacy, content.exportDate ?? content.exportedAt), complete: false }
  } catch {
    throw new Error('O backup está incompleto ou danificado.')
  }
}

export async function restoreBackup(db: Dexie, storage: Storage, parsed: ParsedBackup): Promise<void> {
  const { backup, complete } = parsed
  const known = new Set(db.tables.map(table => table.name))
  const unknown = Object.keys(backup.tables).filter(name => !known.has(name))
  if (unknown.length > 0) {
    throw new Error('Este backup tem dados que esta versão do VTT não conhece. Atualize o VTT e tente de novo.')
  }

  const previousStorage = readCampaignStorage(storage)
  try {
    await db.transaction('rw', db.tables, async () => {
      for (const [name, records] of Object.entries(backup.tables)) {
        const table = db.table(name)
        if (complete) await table.clear()
        await table.bulkPut(records)
      }
      writeCampaignStorage(storage, backup.storage, complete)
    })
  } catch (error) {
    writeCampaignStorage(storage, previousStorage, true)
    throw error
  }
}

function countStored(backup: CampaignBackup, key: string): number {
  try {
    const list: unknown = JSON.parse(backup.storage[key] ?? '[]')
    return Array.isArray(list) ? list.length : 0
  } catch {
    return 0
  }
}

export function describeBackup({ backup, complete }: ParsedBackup): string {
  const counts = [
    ['Mapas', backup.tables.maps?.length ?? 0],
    ['Heróis', backup.tables.characters?.length ?? 0],
    ['NPCs', backup.tables.npcs?.length ?? 0],
    ['Criaturas', backup.tables.creatures?.length ?? 0],
    ['Sessões', backup.tables.sessionNotes?.length ?? 0],
    ['Na mesa', countStored(backup, 'vtp_tableEntities')],
    ['Missões', countStored(backup, 'vtt_campaign_quests')],
    ['Documentos', countStored(backup, 'vtt_campaign_handouts')],
  ]
  const lines = counts.map(([label, count]) => `${label}: ${count}`)
  const warning = complete
    ? 'A campanha atual será substituída por esta.'
    : 'Este backup é de um formato antigo e não guarda tudo. O que ele tem será somado à campanha atual.'
  return `${lines.join('\n')}\n\n${warning}`
}
