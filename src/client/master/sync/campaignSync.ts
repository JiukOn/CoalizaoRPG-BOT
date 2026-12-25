import type { Dexie } from 'dexie'
import type { CampaignBackup } from '../../../protocol/campaign.ts'
import { createBackup, readCampaignStorage, restoreBackup } from '../campaignBackup.ts'
import { CampaignChangedElsewhere, ServerRefused, campaignApi } from './campaignApi.ts'
import { chooseSource } from './chooseSource.ts'

const TOKEN_KEY = 'vtp-sync-token'
const PENDING_KEY = 'vtp-sync-pending'
const SEEDED_KEY = 'vtp-seed-version'
const SAVE_EVERY_MS = 1500
const RETRY_EVERY_MS = 8000
const START_ATTEMPTS = 10
const START_WAIT_MS = 500

export type SyncStatus = 'saved' | 'saving' | 'offline' | 'browserOnly' | 'conflict'
export type Choice = 'server' | 'browser'
export type AskWhich = (server: CampaignBackup, browser: CampaignBackup) => Promise<Choice>

type Key = string | number

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

let status: SyncStatus = 'saving'
const listeners = new Set<() => void>()

function setStatus(next: SyncStatus) {
  if (next === status) return
  status = next
  for (const listener of listeners) listener()
}

export const syncStatus = {
  get: () => status,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
}

async function findServerToken(): Promise<string | null> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await campaignApi.token()
    } catch (error) {
      if (error instanceof ServerRefused || attempt === START_ATTEMPTS) throw error
      await wait(START_WAIT_MS)
    }
  }
}

function markSynced(token: string) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.removeItem(PENDING_KEY)
}

export async function loadCampaign(db: Dexie, askWhich: AskWhich): Promise<{ sendAll: boolean }> {
  let server: string | null
  try {
    server = await findServerToken()
  } catch (error) {
    setStatus(error instanceof ServerRefused ? 'browserOnly' : 'offline')
    return { sendAll: false }
  }

  let source = chooseSource({
    server,
    synced: localStorage.getItem(TOKEN_KEY),
    pending: localStorage.getItem(PENDING_KEY) !== null,
    fresh: localStorage.getItem(SEEDED_KEY) === null,
  })
  if (source === 'same') return { sendAll: false }
  if (source === 'browser') {
    if (server === null) localStorage.removeItem(TOKEN_KEY)
    return { sendAll: true }
  }

  const { token, backup } = await campaignApi.read()
  if (source === 'ask') {
    const browser = await createBackup(db, localStorage)
    source = await askWhich(backup, browser)
    if (source === 'browser') {
      localStorage.setItem(TOKEN_KEY, token)
      localStorage.setItem(PENDING_KEY, '1')
      return { sendAll: true }
    }
    await campaignApi.keepCopy(browser)
  }
  await restoreBackup(db, localStorage, { backup, complete: true })
  markSynced(token)
  return { sendAll: false }
}

export function keepCampaignSaved(db: Dexie) {
  const changed = new Map<string, Set<Key>>()
  let savedStorage = readCampaignStorage(localStorage)
  let sendAll = false
  let started = false
  let busy = false
  let retryAt = 0

  function note(table: string, key: Key) {
    localStorage.setItem(PENDING_KEY, '1')
    if (!changed.has(table)) changed.set(table, new Set())
    changed.get(table)!.add(key)
  }

  for (const table of db.tables) {
    table.hook('creating', function creating(key, record) {
      const known = key ?? record.id
      if (known === undefined) this.onsuccess = created => note(table.name, created)
      else note(table.name, known)
    })
    table.hook('updating', (_changes, key) => { note(table.name, key) })
    table.hook('deleting', key => { note(table.name, key) })
  }

  function storageChanges() {
    const current = readCampaignStorage(localStorage)
    const changes: Record<string, string | null> = {}
    for (const key of new Set([...Object.keys(savedStorage), ...Object.keys(current)])) {
      if (savedStorage[key] !== current[key]) changes[key] = current[key] ?? null
    }
    return { current, changes, any: Object.keys(changes).length > 0 }
  }

  async function sendEverything() {
    const taken = [...changed]
    changed.clear()
    try {
      const current = readCampaignStorage(localStorage)
      const token = await campaignApi.replace(localStorage.getItem(TOKEN_KEY), await createBackup(db, localStorage))
      savedStorage = current
      sendAll = false
      return token
    } catch (error) {
      for (const [table, keys] of taken) for (const key of keys) note(table, key)
      throw error
    }
  }

  async function sendChanges(base: string) {
    const { current, changes } = storageChanges()
    const taken = [...changed]
    changed.clear()
    try {
      const put: Record<string, Record<string, unknown>[]> = {}
      const remove: Record<string, Key[]> = {}
      for (const [table, keys] of taken) {
        const list = [...keys]
        const records = await db.table(table).bulkGet(list)
        put[table] = records.filter(record => record !== undefined)
        remove[table] = list.filter((_key, index) => records[index] === undefined)
      }
      const token = await campaignApi.change({ base, put, remove, storage: changes })
      savedStorage = current
      return token
    } catch (error) {
      for (const [table, keys] of taken) for (const key of keys) note(table, key)
      throw error
    }
  }

  async function reconnect() {
    const server = await campaignApi.token()
    const synced = localStorage.getItem(TOKEN_KEY)
    if (server === null) {
      localStorage.removeItem(TOKEN_KEY)
      sendAll = true
    } else if (server !== synced) {
      throw new CampaignChangedElsewhere()
    } else if (localStorage.getItem(PENDING_KEY) !== null) {
      sendAll = true
    }
  }

  async function save() {
    if (!started || busy || status === 'conflict' || status === 'browserOnly' || Date.now() < retryAt) return
    busy = true
    const before = localStorage.getItem(TOKEN_KEY)
    try {
      if (status === 'offline') await reconnect()
      const base = localStorage.getItem(TOKEN_KEY)
      if (!sendAll && base !== null && changed.size === 0 && !storageChanges().any) {
        setStatus('saved')
        return
      }
      setStatus('saving')
      const token = sendAll || base === null ? await sendEverything() : await sendChanges(base)
      localStorage.setItem(TOKEN_KEY, token)
      if (changed.size === 0 && !storageChanges().any) localStorage.removeItem(PENDING_KEY)
      setStatus('saved')
    } catch (error) {
      if (error instanceof CampaignChangedElsewhere) {
        if (localStorage.getItem(TOKEN_KEY) === before) setStatus('conflict')
      } else if (error instanceof ServerRefused) {
        setStatus('browserOnly')
      } else {
        retryAt = Date.now() + RETRY_EVERY_MS
        setStatus('offline')
      }
    } finally {
      busy = false
    }
  }

  setInterval(() => { void save() }, SAVE_EVERY_MS)
  window.addEventListener('pagehide', () => {
    if (started && storageChanges().any) localStorage.setItem(PENDING_KEY, '1')
  })

  return {
    start(all: boolean) {
      sendAll = all
      started = true
      void save()
    },
  }
}
