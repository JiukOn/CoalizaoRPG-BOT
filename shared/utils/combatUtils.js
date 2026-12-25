/* ============================================================
   VTP COALIZÃO — Combat Utility Functions
   Initiative, attack resolution, damage calculation
   ============================================================ */

import { findEquippedWeapon } from './equipment.js'
import { rollDice, classifyD20 } from './diceRoller.js'
import { getBonus } from './characterUtils.js'
import { getAttributeBonus } from './attributeRules.js'
import { getModificationBonuses } from './craftingWorkshop.js'

/**
 * Rolls initiative for a list of entities
 * @param {Array} entities - Array of { id, name, dex } objects
 * @returns {Array} Sorted array with initiative results
 */
export function rollInitiative(entities) {
  return entities
    .map(entity => {
      const roll = rollDice(1, 20)[0]
      const bonus = getBonus(entity.dex || 0)
      return {
        ...entity,
        initiativeRoll: roll,
        initiativeBonus: bonus,
        initiativeTotal: roll + bonus,
        classification: classifyD20(roll),
      }
    })
    .sort((a, b) => b.initiativeTotal - a.initiativeTotal)
}

export const ATTACK_TYPES = {
  melee: { label: 'Corpo a Corpo', attackAttr: 'frc', defenseAttr: 'frc' },
  ranged: { label: 'Distância', attackAttr: 'pre', defenseAttr: 'frc' },
  magic: { label: 'Energético', attackAttr: 'enr', defenseAttr: 'res' },
}

export function parseDamageFormula(formula) {
  const match = String(formula || '').match(/^\s*(\d+)d(4|20)\s*(?:([+-])\s*(\d+))?\s*$/i)
  if (!match) return null
  const modifier = match[4] ? Number(match[3] + match[4]) : 0
  return { count: Math.min(20, Number(match[1])), faces: Number(match[2]), modifier }
}

export function getWeaponDamage(entity) {
  const formula = findEquippedWeapon(entity?.equipment)?.weapon.damage || entity?.weaponDamage || ''
  return parseDamageFormula(formula) ? formula : ''
}

export function getWeaponModifications(entity) {
  return findEquippedWeapon(entity?.equipment)?.weapon.modifications || entity?.weaponModifications || []
}

export function getDefense(entity, attackType = 'melee', extraBonus = 0) {
  const { defenseAttr } = ATTACK_TYPES[attackType] || ATTACK_TYPES.melee
  return getAttributeBonus(entity, defenseAttr)
    + (Number(entity?.defenseBonus) || 0)
    + (Number(extraBonus) || 0)
}

export function rollDamage(attacker, attackType, defense, formula = getWeaponDamage(attacker)) {
  const weapon = parseDamageFormula(formula)
  const { count, faces, modifier } = weapon || { count: 1, faces: 4, modifier: 0 }
  const { attackAttr } = ATTACK_TYPES[attackType] || ATTACK_TYPES.melee
  const attributeBonus = getAttributeBonus(attacker, attackAttr)
  const ownWeapon = weapon && formula === getWeaponDamage(attacker)
  const modificationBonus = ownWeapon ? getModificationBonuses(getWeaponModifications(attacker), attackAttr).damage : 0
  const unarmed = !weapon && attackType === 'melee'
  const damageBonus = (unarmed ? Math.max(0, Math.floor(attributeBonus / 2)) : attributeBonus) + modificationBonus
  const damageRoll = rollDice(count, faces).reduce((sum, value) => sum + value, 0) + modifier
  return {
    damageFormula: weapon ? formula.trim() : '1d4',
    damageRoll,
    damageBonus,
    damage: Math.max(0, damageRoll + damageBonus - defense),
  }
}

export function resolveAttack({ attacker, defender, attackType = 'melee', damageFormula, defenseBonus = 0 }) {
  const type = ATTACK_TYPES[attackType] ? attackType : 'melee'
  const { label, attackAttr, defenseAttr } = ATTACK_TYPES[type]
  const attackRoll = rollDice(1, 20)[0]
  const attackBonus = getAttributeBonus(attacker, attackAttr)
    + getModificationBonuses(getWeaponModifications(attacker), attackAttr).attack
  const attackTotal = attackRoll + attackBonus
  const defense = getDefense(defender, type, defenseBonus)
  const hit = attackRoll !== 1 && (attackRoll === 20 || attackTotal >= defense)

  return {
    attackType: type,
    typeLabel: label,
    attackAttr,
    defenseAttr,
    attackRoll,
    attackBonus,
    attackTotal,
    defense,
    hit,
    ...(hit
      ? rollDamage(attacker, type, defense, damageFormula || undefined)
      : { damage: 0 }),
  }
}

/**
 * Resolves a dodge attempt (esquiva)
 * Defender: 1d20 + DEX vs attacker's roll
 */
export function resolveDodge(defenderDEX, attackerRollTotal) {
  const dodgeRoll = rollDice(1, 20)[0]
  const dodgeTotal = dodgeRoll + getBonus(defenderDEX)

  return {
    dodgeRoll,
    dodgeTotal,
    dodged: dodgeTotal > attackerRollTotal,
  }
}
