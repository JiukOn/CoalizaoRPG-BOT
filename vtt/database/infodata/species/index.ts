import type { ContentRecord } from '../record.ts'

export const BASE_SPECIES = Object.values(import.meta.glob<ContentRecord>('./*.json', { eager: true, import: 'default' }))
