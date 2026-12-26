import type { Item } from '../../src/rules/equipment.ts'

export interface ContentRecord {
  id: string
  name: string | object
  [key: string]: unknown
}

export type ItemRecord = Item & { id: string }
