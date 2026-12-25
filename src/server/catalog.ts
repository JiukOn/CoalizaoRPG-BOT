import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildMerchantCatalogs } from '../../shared/utils/merchantShop.js'
import type { Item, ItemsById } from '../rules/equipment.ts'
import { createSkills } from '../rules/skills.ts'
import type { Ability, Skills } from '../rules/skills.ts'
import { createTendencies } from '../rules/tendencies.ts'
import type { Tendencies } from '../rules/tendencies.ts'
import { getWeaponModificationOptions } from '../rules/weaponModifications.ts'
import type { Modification } from '../rules/weaponModifications.ts'

const CONTENT = fileURLToPath(new URL('../../database/infodata/', import.meta.url))

export interface Catalog {
  items: Item[]
  itemsById: ItemsById
  tendencies: Tendencies
  skills: Skills
  modifications: Modification[]
  goods: ReadonlyMap<string, Item>
}

function readRecords<T>(folder: string): T[] {
  const root = join(CONTENT, folder)
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.json'))
    .map(file => JSON.parse(readFileSync(join(root, file), 'utf8')) as T)
}

export function loadCatalog(): Catalog {
  const items = readRecords<Item & { id: string }>('items')
  return {
    items,
    itemsById: new Map(items.map(item => [item.id, item])),
    skills: createSkills(readRecords<Ability>('skills')),
    modifications: getWeaponModificationOptions(readRecords<Modification>('modifications')),
    goods: new Map(Object.values(buildMerchantCatalogs(items)).flatMap(shop => shop.items.map((item: Item) => [item.id!, item] as const))),
    tendencies: createTendencies(readRecords<{ id: string; name: unknown }>('tendencies')),
  }
}
