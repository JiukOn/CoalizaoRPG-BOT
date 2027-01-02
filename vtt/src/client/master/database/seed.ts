import type { Table } from 'dexie'
import { BASE_DOMAINS } from '@data/ambients/index.ts'
import { BASE_AURAS } from '@data/auras/index.ts'
import { CLASS_DATA } from '@data/classes/index.ts'
import { BASE_CREATURES } from '@data/creatures/index.ts'
import { BASE_ELEMENTS } from '@data/elements/index.ts'
import { BASE_HEROES } from '@data/heroes/index.ts'
import { BASE_ITEMS } from '@data/items/index.ts'
import { BASE_MODIFICATIONS } from '@data/modifications/index.ts'
import { BASE_NPCS } from '@data/npcs/index.ts'
import { BASE_SESSIONS } from '@data/sessions/index.ts'
import { BASE_ABILITIES } from '@data/skills/index.ts'
import { BASE_SPECIES } from '@data/species/index.ts'
import { db } from './database.ts'
import { ID_ALIASES } from './idAliases.ts'
import { adoptAbilitySlots, applyIdAliases, mergeSeed, toBaseline, type Baseline, type SeedRecord } from './seedMerge.ts'
import { repairOldRecord, toCreature, toHero, toNpc } from './seedRecords.ts'

const VERSION_KEY = 'vtp-seed-version'
const BASELINE_KEY = 'vtp-seed-baseline'
const VERSION = '12.13.0'
const CAMPAIGN = 'coalizao'

const EDITABLE = ['creatures', 'npcs', 'characters'] as const
const TABLES = [...EDITABLE, 'abilities', 'items', 'modifications', 'sessionNotes', 'elements', 'domains', 'classes', 'species', 'auras', 'ambients']

type EditableTable = (typeof EDITABLE)[number]

const tableOf = (name: string): Table<object, string | number> => db.table(name)
const flag = (records: object[]) => records.map(record => ({ ...record, isCustom: 'isCustom' in record && record.isCustom ? 1 : 0 }))
const asOfficial = (records: object[]) => records.map(record => ({ ...record, isCustom: 0 }))

function readBaselines(): Partial<Record<EditableTable, Baseline>> {
  try {
    return JSON.parse(localStorage.getItem(BASELINE_KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

async function replaceAll(name: string, records: object[]) {
  await tableOf(name).clear()
  await tableOf(name).bulkPut(records)
}

async function replaceUnedited(name: string, records: { id: string }[]) {
  const edited = new Set((await tableOf(name).toArray() as SeedRecord[]).filter(({ isCustom }) => isCustom).map(({ id }) => String(id)))
  await tableOf(name).filter(record => !edited.has(String((record as SeedRecord).id))).delete()
  await tableOf(name).bulkPut(asOfficial(records.filter(({ id }) => !edited.has(id))))
}

async function replaceOfficial(name: string, records: object[]) {
  await tableOf(name).where('isCustom').equals(0).delete()
  await tableOf(name).bulkPut(asOfficial(records))
}

async function seedEditable(name: EditableTable, incoming: SeedRecord[], baseline: Baseline | undefined) {
  const table = tableOf(name)
  const stored = await table.toArray() as SeedRecord[]
  const { put, remove } = mergeSeed({ existing: stored, incoming, baseline, keepWithoutBaseline: name === 'characters' })
  const replaced = new Set([...put.map(({ id }) => id), ...remove].map(String))
  const kept = stored.filter(({ id }) => !replaced.has(String(id))).map(record => {
    const source = incoming.find(({ id }) => String(id) === String(record.id))
    const current = adoptAbilitySlots(applyIdAliases(record, ID_ALIASES), source)
    return source ? { ...current, ...repairOldRecord(current, source, baseline !== undefined) } : current
  })
  await table.bulkDelete(remove)
  await table.bulkPut([...kept, ...put])
}

export async function seedDatabase() {
  if (localStorage.getItem(VERSION_KEY) === VERSION) return
  const baselines = readBaselines()
  const editable: Record<EditableTable, SeedRecord[]> = {
    creatures: BASE_CREATURES.map(toCreature),
    npcs: BASE_NPCS.map(toNpc),
    characters: BASE_HEROES.map(toHero),
  }

  try {
    await db.transaction('rw', TABLES, async () => {
      for (const name of EDITABLE) await seedEditable(name, editable[name], baselines[name])
      await replaceOfficial('abilities', BASE_ABILITIES)
      await replaceOfficial('items', BASE_ITEMS)
      await replaceAll('modifications', BASE_MODIFICATIONS)
      await replaceAll('elements', asOfficial(BASE_ELEMENTS))
      await replaceUnedited('domains', BASE_DOMAINS)
      await replaceUnedited('ambients', BASE_DOMAINS.map(domain => ({ ...domain, ambientId: domain.id })))
      await replaceAll('classes', flag(CLASS_DATA.map(record => ({ ...record, classId: record.id }))))
      await replaceAll('species', flag(BASE_SPECIES.map(record => ({ ...record, speciesId: record.id }))))
      await replaceAll('auras', flag(BASE_AURAS.map(record => ({ ...record, auraId: record.id }))))
      if (await tableOf('sessionNotes').where({ campaignId: CAMPAIGN }).count() === 0) {
        await tableOf('sessionNotes').bulkPut(BASE_SESSIONS.map(session => ({ ...session, campaignId: CAMPAIGN })))
      }
    })
    localStorage.setItem(BASELINE_KEY, JSON.stringify(Object.fromEntries(EDITABLE.map(name => [name, toBaseline(editable[name])]))))
    localStorage.setItem(VERSION_KEY, VERSION)
  } catch (error) {
    console.error('Não consegui preparar o acervo da campanha:', error)
  }
}
