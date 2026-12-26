import { getEntityName } from '../../shared/utils/entityFormatting.js'
import type { Attribute } from './attributes.ts'
import type { Item } from './equipment.ts'

export const MODIFICATION_PRICE = 100

export interface Modification {
  id: string
  name: string | object
  category?: string
  applicableTo?: string[]
}

interface ModificationResult {
  updatedWeapon: Item | null | undefined
  success: boolean
  message: string
}

const PENALTY = 'penalidade'

export function getWeaponModificationOptions(modifications: Modification[]): Modification[] {
  return modifications
    .filter(option => option.applicableTo?.includes('weapon') && option.category !== PENALTY)
    .sort((a, b) => getEntityName(a.name).localeCompare(getEntityName(b.name), 'pt-BR'))
}

export function applyWeaponModification(weapon: Item | null | undefined, modification?: Modification): ModificationResult {
  const refuse = (message: string) => ({ updatedWeapon: weapon, success: false, message })
  if (!weapon) return refuse('Nenhuma arma selecionada.')
  if (!modification?.applicableTo?.includes('weapon')) return refuse('Esta modificação não serve para armas.')
  const name = getEntityName(modification.name)
  if (weapon.modifications?.includes(modification.id)) return refuse(`${weapon.name} já tem a modificação ${name}.`)
  return {
    updatedWeapon: { ...weapon, modifications: [modification.id] },
    success: true,
    message: `**${weapon.name}** recebeu a modificação **${name}**.`,
  }
}

export function removeWeaponModification(weapon: Item | null | undefined): ModificationResult {
  if (!weapon?.modifications?.length) {
    return { updatedWeapon: weapon, success: false, message: 'Esta arma não tem modificação.' }
  }
  return {
    updatedWeapon: { ...weapon, modifications: [] },
    success: true,
    message: `**${weapon.name}** ficou sem modificação.`,
  }
}

export function getModificationBonuses(modifications: string[] = [], attackAttribute: Attribute = 'frc') {
  const count = (id: string, applies = true) => (applies && modifications.includes(id) ? 1 : 0)
  return {
    attack: count('heavyweight') + count('lightweight', attackAttribute === 'pre'),
    damage: count('sharpened') + count('piercer'),
  }
}
