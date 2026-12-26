import type { GameClass } from '../../../src/rules/evolution.ts'
import type { ContentRecord } from '../record.ts'

export type ClassRecord = ContentRecord & GameClass & {
  lockEnr?: boolean
  legacyAbilityId?: string
  multipliers?: Record<string, number>
}

export const CLASS_DATA = Object.values(import.meta.glob<ClassRecord>('./**/*.json', { eager: true, import: 'default' }))
