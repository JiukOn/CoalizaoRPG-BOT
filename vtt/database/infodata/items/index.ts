import type { ItemRecord } from '../record.ts'

export const BASE_ITEMS = Object.values(import.meta.glob<ItemRecord>('./**/*.json', { eager: true, import: 'default' }))
