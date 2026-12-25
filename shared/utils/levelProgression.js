import { LEVEL_POINTS } from './characterUtils.js'
import { getCurrentHp, getMaxEnr, getMaxHp } from './attributeRules.js'

export const MAX_LEVEL = 10

export function getXpToNextLevel(level = 1) {
  return 20 * Math.max(1, Number(level) || 1)
}

export function getLevelPoints(level) {
  return LEVEL_POINTS[level] || 0
}

export function calculateLevelProgress(xp = 0, level = 1) {
  const current = Math.max(0, Number(xp) || 0)
  const required = getXpToNextLevel(level)
  const atMaxLevel = level >= MAX_LEVEL
  return {
    level,
    xp: current,
    nextLevelXp: atMaxLevel ? null : required,
    progressPercent: atMaxLevel ? 100 : Math.min(100, Math.round((current / required) * 100)),
    canLevelUp: !atMaxLevel && current >= required,
  }
}

export function applyLevelUp(entity, { attributeIncreases = {} } = {}) {
  const attributes = { ...(entity.attributes || {}) }
  for (const [key, increase] of Object.entries(attributeIncreases)) {
    if (typeof increase === 'number') attributes[key] = (attributes[key] || 0) + increase
  }

  const level = entity.level || 1
  const next = {
    ...entity,
    level: level + 1,
    xp: Math.max(0, (Number(entity.xp) || 0) - getXpToNextLevel(level)),
    attributes,
  }
  const maxHp = getMaxHp(next)
  const maxEnr = getMaxEnr(next)
  const previousMaxEnr = getMaxEnr(entity)

  return {
    ...next,
    maxHp,
    hp: Math.max(0, getCurrentHp(entity) + maxHp - getMaxHp(entity)),
    maxEnr,
    enr: Math.max(0, (Number(entity.enr ?? previousMaxEnr) || 0) + maxEnr - previousMaxEnr),
  }
}
