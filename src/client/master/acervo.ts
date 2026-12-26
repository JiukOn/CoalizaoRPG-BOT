import { CLASS_DATA as CLASSES } from '@data/classes/index.ts'
import { BASE_ITEMS as ITEMS } from '@data/items/index.ts'
import { BASE_PERSONALITIES as PERSONALITIES } from '@data/personalities/index.ts'
import { BASE_SPECIES as SPECIES } from '@data/species/index.ts'
import { getEntityName } from '../../rules/text.ts'
import { mapAttributes } from '../../rules/attributes.ts'
import type { AttributeValues } from '../../rules/attributes.ts'
import type { CreatureModel } from '../../rules/creatureForge.ts'
import type { ItemOption, NamedOption, NpcCatalog } from '../../rules/npcGenerator.ts'

interface ContentRecord {
  id: string
  name: string | object | null
}

interface ClassRecord extends ContentRecord {
  multipliers?: Record<string, number>
}

interface ItemRecord extends ContentRecord {
  category?: string
  type?: string
  rarity?: string
  damage?: string | null
  stats?: Partial<AttributeValues>
}

export interface CreatureRecord extends ContentRecord, Partial<AttributeValues> {
  level?: number
}

const CLASS_FILES = import.meta.glob<ClassRecord>('../../../database/infodata/classes/*/*.json', { eager: true, import: 'default' })

const MIN_LEVEL_BY_FOLDER: Record<string, number> = { base: 1, evolved: 5, special: 10, transevolved: 10 }

const SLOT_BY_TYPE: Record<string, ItemOption['slot']> = {
  'Vestimenta - Cabeça': 'Head',
  'Vestimenta - Corpo': 'Chest',
  'Vestimenta - Perna': 'Legs',
  'Vestimenta - Pé': 'Feet',
}

function toOptions(records: ContentRecord[], ignored: string[]): NamedOption[] {
  return records
    .filter(record => !ignored.includes(record.id))
    .map(record => ({ id: record.id, name: getEntityName(record.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

function loadClasses(): NpcCatalog['classes'] {
  const minLevels = new Map(Object.entries(CLASS_FILES).map(([path, record]) =>
    [record.id, MIN_LEVEL_BY_FOLDER[path.split('/').at(-2) ?? ''] ?? 1]))
  const records = new Map((CLASSES as ClassRecord[]).map(record => [record.id, record]))
  return toOptions(CLASSES as ClassRecord[], ['unclassified']).map(option => ({
    ...option,
    minLevel: minLevels.get(option.id) ?? 1,
    multipliers: mapAttributes(key => {
      const multipliers = records.get(option.id)?.multipliers
      return multipliers?.[key] ?? multipliers?.[key.toUpperCase()] ?? 1
    }),
  }))
}

function loadItems(): ItemOption[] {
  return (ITEMS as ItemRecord[]).flatMap(item => {
    const slot = item.category === 'weapons' ? 'Right Hand' : SLOT_BY_TYPE[item.type ?? '']
    if (!slot || item.rarity !== 'comum') return []
    return [{ id: item.id, name: getEntityName(item.name), slot, stats: item.stats ?? {}, damage: item.damage || null }]
  })
}

export const npcCatalog: NpcCatalog = {
  classes: loadClasses(),
  species: toOptions(SPECIES as ContentRecord[], ['undefined']),
  personalities: toOptions(PERSONALITIES as ContentRecord[], ['undefined']),
  items: loadItems(),
}

export function toCreatureModels(records: CreatureRecord[]): CreatureModel[] {
  return records
    .map(record => ({
      id: record.id,
      name: getEntityName(record.name),
      level: Number(record.level) || 1,
      attributes: mapAttributes(key => Number(record[key]) || 0),
    }))
    .filter(model => Object.values(model.attributes).some(value => value > 0))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}
