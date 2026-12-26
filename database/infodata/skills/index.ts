import type { Ability } from '../../../src/rules/skills.ts'

export const BASE_ABILITIES = Object.values(import.meta.glob<Ability>('./**/*.json', { eager: true, import: 'default' }))
