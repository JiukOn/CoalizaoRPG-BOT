import { getEntityName } from './entityFormatting.js'

const PENALTY = 'penalidade'

export function getWeaponModificationOptions(modifications) {
  return modifications
    .filter(mod => mod.applicableTo?.includes('weapon') && mod.category !== PENALTY)
    .sort((a, b) => getEntityName(a.name).localeCompare(getEntityName(b.name), 'pt-BR'))
}

export function applyWeaponModification(weapon, modification) {
  if (!weapon) return { updatedWeapon: weapon, success: false, message: 'Nenhuma arma selecionada.' }
  if (!modification?.applicableTo?.includes('weapon')) {
    return { updatedWeapon: weapon, success: false, message: 'Esta modificação não serve para armas.' }
  }
  const name = getEntityName(modification.name)
  if (weapon.modifications?.includes(modification.id)) {
    return { updatedWeapon: weapon, success: false, message: `${weapon.name} já tem a modificação ${name}.` }
  }
  return {
    updatedWeapon: { ...weapon, modifications: [modification.id] },
    success: true,
    message: `🔧 **${weapon.name}** recebeu a modificação **${name}**.`,
  }
}

export function removeWeaponModification(weapon) {
  if (!weapon?.modifications?.length) {
    return { updatedWeapon: weapon, success: false, message: 'Esta arma não tem modificação.' }
  }
  return {
    updatedWeapon: { ...weapon, modifications: [] },
    success: true,
    message: `🔩 **${weapon.name}** ficou sem modificação.`,
  }
}

export function getModificationBonuses(modifications = [], attackAttr = 'frc') {
  const has = id => modifications.includes(id)
  return {
    attack: (has('heavyweight') ? 1 : 0) + (has('lightweight') && attackAttr === 'pre' ? 1 : 0),
    damage: (has('sharpened') ? 1 : 0) + (has('piercer') ? 1 : 0),
  }
}
