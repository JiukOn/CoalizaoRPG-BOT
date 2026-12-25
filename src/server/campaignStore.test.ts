import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CampaignBackup } from '../protocol/campaign.ts'
import { CampaignConflict, openCampaignStore } from './campaignStore.ts'

let folder: string
let store: ReturnType<typeof openCampaignStore>
let clock: number

const campaign = (name: string): CampaignBackup => ({
  app: 'vtt-coalizao',
  format: 2,
  exportedAt: '',
  tables: { maps: [], characters: [{ id: 1, name }, { id: '1', name: 'Texto' }] },
  storage: { vtt_master_notes: '"segredo"' },
})
const nothing = { put: {}, remove: {}, storage: {} }

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'vtt-'))
  clock = Date.parse('2026-12-25T10:00:00Z')
  store = openCampaignStore(folder, () => new Date(clock += 1000))
})
afterEach(() => {
  store.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('campanha no servidor', () => {
  it('devolve a campanha igual, sem confundir id numérico com texto', () => {
    expect(store.read()).toBeNull()
    store.replace(null, campaign('Ravi'))
    const { tables, storage } = store.read()!
    expect(tables.maps).toEqual([])
    expect(tables.characters).toHaveLength(2)
    expect(tables.characters).toEqual(expect.arrayContaining(campaign('Ravi').tables.characters!))
    expect(storage).toEqual(campaign('Ravi').storage)
  })

  it('grava só o que mudou e recusa quem está atrasado', () => {
    const first = store.replace(null, campaign('Ravi'))
    const second = store.change({
      base: first,
      put: { characters: [{ id: 1, name: 'Lina' }], maps: [{ id: 7 }] },
      remove: { characters: ['1'] },
      storage: { vtt_master_notes: null, vtp_tableEntities: '[]' },
    })
    expect(second).not.toBe(first)
    expect(store.read()).toMatchObject({
      tables: { characters: [{ id: 1, name: 'Lina' }], maps: [{ id: 7 }] },
      storage: { vtp_tableEntities: '[]' },
    })
    expect(() => store.change({ base: first, ...nothing })).toThrow(CampaignConflict)
    expect(() => store.replace(null, campaign('Outra'))).toThrow(CampaignConflict)
    expect(store.token()).toBe(second)
  })

  it('guarda a campanha substituída e uma cópia por dia', () => {
    let token = store.replace(null, campaign('Ravi'))
    token = store.change({ base: token, ...nothing })
    token = store.change({ base: token, ...nothing })
    expect(store.listCopies()).toHaveLength(1)
    clock += 86_400_000
    token = store.change({ base: token, ...nothing })
    store.replace(token, campaign('Nova'))
    const copies = store.listCopies()
    expect(copies.map(name => name.split('_')[2])).toEqual(['diaria.coalizao', 'diaria.coalizao', 'substituida.coalizao'])
    const kept = JSON.parse(readFileSync(join(folder, 'copias', copies[2]!), 'utf8'))
    expect(JSON.stringify(kept.tables.characters)).toContain('Ravi')
  })

  it('continua de onde parou depois de reiniciar', () => {
    const token = store.replace(null, campaign('Ravi'))
    store.close()
    store = openCampaignStore(folder)
    expect(store.token()).toBe(token)
  })
})
