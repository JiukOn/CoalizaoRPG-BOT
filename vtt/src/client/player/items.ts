import { BASE_ITEMS } from '@data/items/index.ts'
import type { Item } from '../../rules/equipment.ts'

export const ITEMS_BY_ID = new Map((BASE_ITEMS as Item[]).map(item => [item.id ?? '', item]))
