import { getI18nText } from './text.ts'

export const NPC_ROLES = ['Comerciante', 'Nobre', 'Guarda', 'Outro']

const RELATIONS = ['Aliado', 'Neutro', 'Hostil']

export function getNpcRole(type: unknown): string {
  const role = getI18nText(type)
  return RELATIONS.includes(role) ? '' : role
}
