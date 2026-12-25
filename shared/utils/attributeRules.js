import { getEntityKind } from './entityKind.js'

export const ATTRIBUTE_KEYS = ['vit', 'dex', 'crm', 'frc', 'int', 'res', 'pre', 'enr']

const toNumber = value => Number(value) || 0

export function calculateFinalValue(base, multiplier = 1, modifier = 0) {
  if (toNumber(base) <= 0) return 0
  return toNumber(base) * toNumber(multiplier) + toNumber(modifier)
}

export function calculateAttributeBonus(finalValue) {
  return Math.trunc(toNumber(finalValue) / 5)
}

export function getFinalAttribute(entity, key) {
  if (!entity) return 0
  const value = calculateFinalValue(
    entity.attributes?.[key] ?? entity[key],
    entity.multipliers?.[key] ?? 1,
    entity.tempModifiers?.[key],
  )
  return value - toNumber(entity.attributeLosses?.[key])
}

export function getFinalAttributes(entity) {
  return Object.fromEntries(ATTRIBUTE_KEYS.map(key => [key, getFinalAttribute(entity, key)]))
}

export function getAttributeBonus(entity, key) {
  return calculateAttributeBonus(getFinalAttribute(entity, key))
}

export function getMaxHp(entity) {
  const fromVitality = Math.max(0, Math.floor(getFinalAttribute(entity, 'vit')))
  if (getEntityKind(entity) === 'hero' && entity.attributes) return fromVitality
  return entity?.maxHp ?? entity?.vitMax ?? fromVitality
}

export function getCurrentHp(entity) {
  return Number(entity?.hp ?? getMaxHp(entity)) || 0
}

export function getMaxEnr(entity) {
  if (getEntityKind(entity) === 'hero' && entity.attributes) {
    return Math.max(0, Math.floor(getFinalAttribute(entity, 'enr')))
  }
  return entity?.maxEnr ?? 20
}
