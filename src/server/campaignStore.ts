import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { APP_ID, FORMAT } from '../protocol/campaign.ts'
import type { CampaignBackup, CampaignChanges } from '../protocol/campaign.ts'

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS campaign (
    only_row INTEGER PRIMARY KEY CHECK (only_row = 1), id TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS records (
    store TEXT NOT NULL, id TEXT NOT NULL, content TEXT NOT NULL, PRIMARY KEY (store, id)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS stores (name TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS storage (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`
const COPY = /^campanha_(\d{8})\d{6}\d{3}_\w+\.coalizao$/
const COPIES_KEPT = 20

const recordKey = (id: unknown) => JSON.stringify(id)

export class CampaignConflict extends Error {}

export function openCampaignStore(folder: string, now = () => new Date()) {
  const copiesFolder = join(folder, 'copias')
  mkdirSync(copiesFolder, { recursive: true })
  const db = new DatabaseSync(join(folder, 'campanha.db'))
  db.exec('PRAGMA journal_mode = WAL')
  db.exec(SCHEMA)

  const readHead = db.prepare('SELECT id, revision, updated_at FROM campaign')
  const writeHead = db.prepare(`INSERT INTO campaign (only_row, id, revision, updated_at) VALUES (1, ?, 1, ?)
    ON CONFLICT (only_row) DO UPDATE SET revision = revision + 1, updated_at = excluded.updated_at`)
  const readStores = db.prepare('SELECT name FROM stores')
  const readRecords = db.prepare('SELECT store, content FROM records')
  const readStorage = db.prepare('SELECT key, value FROM storage')
  const addStore = db.prepare('INSERT OR IGNORE INTO stores (name) VALUES (?)')
  const putRecord = db.prepare('INSERT OR REPLACE INTO records (store, id, content) VALUES (?, ?, ?)')
  const removeRecord = db.prepare('DELETE FROM records WHERE store = ? AND id = ?')
  const putStorage = db.prepare('INSERT OR REPLACE INTO storage (key, value) VALUES (?, ?)')
  const removeStorage = db.prepare('DELETE FROM storage WHERE key = ?')

  function token(): string | null {
    const head = readHead.get()
    return head ? `${head.id}:${head.revision}` : null
  }

  function read(): CampaignBackup | null {
    const head = readHead.get()
    if (!head) return null
    const tables: CampaignBackup['tables'] = Object.fromEntries(readStores.all().map(row => [String(row.name), []]))
    for (const row of readRecords.iterate()) tables[String(row.store)]!.push(JSON.parse(String(row.content)))
    const storage = Object.fromEntries(readStorage.all().map(row => [String(row.key), String(row.value)]))
    return { app: APP_ID, format: FORMAT, exportedAt: String(head.updated_at), tables, storage }
  }

  function listCopies() {
    return readdirSync(copiesFolder).filter(name => COPY.test(name)).sort()
  }

  function keepCopy(backup: CampaignBackup, reason: string) {
    const stamp = now().toISOString().replace(/\D/g, '')
    const path = join(copiesFolder, `campanha_${stamp}_${reason}.coalizao`)
    writeFileSync(`${path}.tmp`, JSON.stringify(backup), { flush: true })
    renameSync(`${path}.tmp`, path)
    for (const old of listCopies().slice(0, -COPIES_KEPT)) rmSync(join(copiesFolder, old))
  }

  function keepDailyCopy() {
    const today = now().toISOString().slice(0, 10).replaceAll('-', '')
    if (listCopies().some(name => COPY.exec(name)?.[1] === today)) return
    const current = read()
    if (current) keepCopy(current, 'diaria')
  }

  function putRecords(tables: CampaignBackup['tables']) {
    for (const [store, records] of Object.entries(tables)) {
      addStore.run(store)
      for (const record of records) putRecord.run(store, recordKey(record.id), JSON.stringify(record))
    }
  }

  function commit(base: string | null, write: () => void): string {
    db.exec('BEGIN IMMEDIATE')
    try {
      if (token() !== base) throw new CampaignConflict()
      write()
      writeHead.run(randomUUID(), now().toISOString())
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    return token()!
  }

  return {
    token,
    read,
    keepCopy,
    listCopies,

    replace(base: string | null, backup: CampaignBackup): string {
      return commit(base, () => {
        const previous = read()
        if (previous) keepCopy(previous, 'substituida')
        db.exec('DELETE FROM records; DELETE FROM stores; DELETE FROM storage')
        putRecords(backup.tables)
        for (const [key, value] of Object.entries(backup.storage)) putStorage.run(key, value)
      })
    },

    change({ base, put, remove, storage }: CampaignChanges): string {
      if (base === null || token() !== base) throw new CampaignConflict()
      keepDailyCopy()
      return commit(base, () => {
        putRecords(put)
        for (const [store, ids] of Object.entries(remove)) {
          for (const id of ids) removeRecord.run(store, recordKey(id))
        }
        for (const [key, value] of Object.entries(storage)) {
          if (value === null) removeStorage.run(key)
          else putStorage.run(key, value)
        }
      })
    },

    close: () => db.close(),
  }
}
