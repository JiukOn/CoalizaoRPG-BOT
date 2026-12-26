import { Dexie, type Table } from 'dexie'
import type { TableEntity } from '../../../protocol/messages.ts'
import type { CreatureRecord } from '../acervo.ts'
import type { StoredMap } from '../map/tableMap.ts'

type Beings = Table<TableEntity, string | number>

interface Tables {
  maps: Table<StoredMap, number, Omit<StoredMap, 'id'> & { campaignId: string, createdAt: string }>
  characters: Beings
  npcs: Beings
  creatures: Table<TableEntity & CreatureRecord, string | number>
}

export const db = new Dexie('VTPCoalizao') as Dexie & Tables

db.version(1).stores({
  campaigns: '++id, name, createdAt',
  characters: '++id, campaignId, name, species, classId, level',
  npcs: '++id, campaignId, name, location, type',
  creatures: '++id, name, type, size, element, isCustom',
  abilities: '++id, name, category, classLink, isCustom',
  items: '++id, name, type, subtype, rarity, isCustom',
  modifications: '++id, name, category',
  maps: '++id, campaignId, name, createdAt',
  encounters: '++id, campaignId, mapId, name, status',
  diceLog: '++id, campaignId, timestamp, roller, diceType, results',
  sessionNotes: '++id, campaignId, sessionNumber, date, content',
})

db.version(2).stores({
  characters: '++id, campaignId, name, species, classId, level, isCustom',
  npcs: '++id, campaignId, name, location, type, isCustom',
})

db.version(3).stores({
  elements: '++id, name',
  domains: '++id, name, type',
})

db.version(4).stores({
  classes: '++id, &classId, name, isCustom',
  species: '++id, &speciesId, name, isCustom',
  auras: '++id, &auraId, name, isCustom',
  ambients: '++id, &ambientId, name, category',
})
