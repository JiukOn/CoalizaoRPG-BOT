import type { Modification } from '../../../src/rules/weaponModifications.ts'

export const BASE_MODIFICATIONS = Object.values(import.meta.glob<Modification>('./*.json', { eager: true, import: 'default' }))
