import { getCurrentHp, getMaxEnr, getMaxHp } from './attributes.ts'
import type { Attribute, AttributeValues } from './attributes.ts'
import type { Entity } from './entity.ts'

const POINTS_BY_LEVEL = [25, 3, 2, 3, 2, 3, 2, 3, 2, 3]

export const MAX_LEVEL = POINTS_BY_LEVEL.length

export function getLevelPoints(level: number): number {
  return POINTS_BY_LEVEL[level - 1] ?? 0
}

export function getTotalPointsForLevel(level: number): number {
  return POINTS_BY_LEVEL.slice(0, Math.max(0, level)).reduce((sum, points) => sum + points, 0)
}

export function getXpToNextLevel(level: unknown = 1): number {
  return 20 * Math.max(1, Number(level) || 1)
}

export function calculateLevelProgress(xp: unknown = 0, level = 1) {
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

interface LevelUpChoices {
  attributeIncreases?: Partial<AttributeValues>
}

export function applyLevelUp<T extends Entity & { enr?: number }>(entity: T, { attributeIncreases = {} }: LevelUpChoices = {}) {
  const attributes: Partial<AttributeValues> = { ...entity.attributes }
  for (const [key, increase] of Object.entries(attributeIncreases) as [Attribute, unknown][]) {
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
