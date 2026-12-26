import { porIniciativa } from '@coalizao/compartilhado/iniciativa.ts'
import { getAttributeBonus, getBonus, getFinalAttribute } from './attributes.ts'
import type { Attribute } from './attributes.ts'
import { classifyD20, rollDice } from './dice.ts'
import { hasEffect, rollTest } from './effects.ts'
import type { Entity } from './entity.ts'
import { findEquippedWeapon, parseDamageFormula } from './equipment.ts'
import { getLoaded } from './projectiles.ts'
import { getModificationBonuses } from './weaponModifications.ts'

export { parseDamageFormula }

type MaybeEntity = Entity | null | undefined

interface AttackRule {
  label: string
  attackAttr: Attribute
  defenseAttr: Attribute
}

export const ATTACK_TYPES = {
  melee: { label: 'Corpo a Corpo', attackAttr: 'frc', defenseAttr: 'frc' },
  ranged: { label: 'Distância', attackAttr: 'pre', defenseAttr: 'frc' },
  magic: { label: 'Energético', attackAttr: 'enr', defenseAttr: 'res' },
} as const satisfies Record<string, AttackRule>

export type AttackType = keyof typeof ATTACK_TYPES

function toAttackType(value: string): AttackType {
  return Object.hasOwn(ATTACK_TYPES, value) ? value as AttackType : 'melee'
}

function rollOne(faces: number): number {
  return rollDice(1, faces)[0]!
}

interface InitiativeEntry {
  name?: string
  initiativeBonus: number
  initiativeTotal: number
}

const toPlace = ({ name = '', initiativeBonus, initiativeTotal }: InitiativeEntry) => ({ nome: name, bonus: initiativeBonus, resultado: initiativeTotal })

export const byInitiative = (a: InitiativeEntry, b: InitiativeEntry) => porIniciativa(toPlace(a), toPlace(b))

export function rollInitiative<T extends { dex?: number, name?: string }>(entities: T[]) {
  return entities
    .map(entity => {
      const roll = rollOne(20)
      const bonus = getBonus(entity.dex)
      return {
        ...entity,
        initiativeRoll: roll,
        initiativeBonus: bonus,
        initiativeTotal: roll + bonus,
        classification: classifyD20(roll),
      }
    })
    .sort(byInitiative)
}

export function getWeaponDamage(entity: MaybeEntity): string {
  const formula = findEquippedWeapon(entity?.equipment)?.weapon.damage || entity?.weaponDamage || ''
  return parseDamageFormula(formula) ? formula : ''
}

export function getWeaponModifications(entity: MaybeEntity): string[] {
  return findEquippedWeapon(entity?.equipment)?.weapon.modifications || entity?.weaponModifications || []
}

export function getDefense(entity: MaybeEntity, attackType = 'melee', extraBonus = 0): number {
  const { defenseAttr } = ATTACK_TYPES[toAttackType(attackType)]
  return getAttributeBonus(entity, defenseAttr)
    + (Number(entity?.defenseBonus) || 0)
    + (Number(extraBonus) || 0)
}

export function rollDamage(attacker: MaybeEntity, attackType: string, defense: number, chosenFormula?: string) {
  const type = toAttackType(attackType)
  const loaded = type === 'ranged' ? getLoaded(attacker) : null
  const ownFormula = loaded?.damage ?? getWeaponDamage(attacker)
  const formula = chosenFormula ?? ownFormula
  const { attackAttr } = ATTACK_TYPES[type]
  const weapon = parseDamageFormula(formula)
  const { count, faces, modifier } = weapon ?? { count: 1, faces: 4, modifier: 0 }
  const attributeBonus = getAttributeBonus(attacker, attackAttr)
  const usesOwnWeapon = weapon && formula === ownFormula
  const modificationBonus = usesOwnWeapon ? getModificationBonuses(loaded?.modifications ?? getWeaponModifications(attacker), attackAttr).damage : 0
  const isUnarmed = !weapon && type === 'melee'
  const damageBonus = (isUnarmed ? Math.max(0, Math.floor(attributeBonus / 2)) : attributeBonus) + modificationBonus
  const damageRoll = rollDice(count, faces).reduce((sum, value) => sum + value, 0) + modifier
  const weaknessLoss = hasEffect(attacker, 'weakness') ? rollOne(4) : 0
  const isDoubled = hasEffect(attacker, 'double_potion')
  return {
    damageFormula: weapon ? formula.trim() : '1d4',
    damageRoll,
    damageBonus,
    weaknessLoss,
    damage: Math.max(0, damageRoll + damageBonus - weaknessLoss - defense) * (isDoubled ? 2 : 1),
  }
}

function getAttackBonus(attacker: MaybeEntity, defender: MaybeEntity, attribute: Attribute): number {
  const strength = getFinalAttribute(attacker, 'frc')
  const cursed = attribute === 'frc' && hasEffect(attacker, 'frailty_curse') && strength > getFinalAttribute(defender, 'frc')
  return cursed ? getBonus(strength - 2) : getAttributeBonus(attacker, attribute)
}

interface Attack {
  attacker: MaybeEntity
  defender: MaybeEntity
  attackType?: string
  damageFormula?: string
  defenseBonus?: number
}

export function resolveAttack({ attacker, defender, attackType = 'melee', damageFormula, defenseBonus = 0 }: Attack) {
  const type = toAttackType(attackType)
  const { label, attackAttr, defenseAttr } = ATTACK_TYPES[type]
  const test = rollTest(attacker, { attribute: attackAttr, action: type === 'magic' ? 'ability' : 'attack' })
  const attackRoll = test.roll
  const attackBonus = getAttackBonus(attacker, defender, attackAttr)
    + test.modifier
    + getModificationBonuses(getWeaponModifications(attacker), attackAttr).attack
  const attackTotal = attackRoll + attackBonus
  const defense = getDefense(defender, type, defenseBonus)
  const isDoubled = hasEffect(attacker, 'double_potion')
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
    notes: isDoubled ? [...test.notes, 'Poção do Dobro: dano em dobro'] : test.notes,
    selfDamage: test.selfDamage,
    ...(hit ? rollDamage(attacker, type, defense, damageFormula || undefined) : { damage: 0 }),
  }
}

export function resolveDodge(defenderDex: number, attackTotal: number) {
  const dodgeRoll = rollOne(20)
  const dodgeTotal = dodgeRoll + getBonus(defenderDex)
  return { dodgeRoll, dodgeTotal, dodged: dodgeTotal > attackTotal }
}
