import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Item, ItemsById } from '../rules/equipment.ts'
import { createTendencies } from '../rules/tendencies.ts'
import type { Tendencies } from '../rules/tendencies.ts'

const CONTENT = fileURLToPath(new URL('../../database/infodata/', import.meta.url))

export interface Catalog {
  items: Item[]
  itemsById: ItemsById
  tendencies: Tendencies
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
    tendencies: createTendencies(readRecords<{ id: string; name: unknown }>('tendencies')),
  }
}
