import { ATTRIBUTES, attributeBonus, mapAttributes } from './attributes.ts'
import type { AttributeValues } from './attributes.ts'

export interface CreatureModel {
  id: string
  name: string
  level: number
  attributes: AttributeValues
}

export function sumAttributes(attributes: AttributeValues): number {
  return ATTRIBUTES.reduce((sum, key) => sum + attributes[key], 0)
}

function expectedTotal(models: CreatureModel[], level: number): number {
  const totals = new Map<number, number[]>()
  for (const model of models) {
    const total = sumAttributes(model.attributes)
    if (total > 0) totals.set(model.level, [...(totals.get(model.level) ?? []), total])
  }
  const averages = [...totals]
    .map(([key, list]) => ({ level: key, total: list.reduce((sum, value) => sum + value, 0) / list.length }))
    .sort((a, b) => a.level - b.level)
  const below = averages.findLast(point => point.level <= level) ?? averages[0]
  const above = averages.find(point => point.level >= level) ?? averages.at(-1)
  if (!below || !above) return 0
  if (above.level === below.level) return below.total
  const progress = (level - below.level) / (above.level - below.level)
  return below.total + (above.total - below.total) * progress
}

export function scaleCreature(model: CreatureModel, level: number, bestiary: CreatureModel[]): AttributeValues {
  const from = expectedTotal(bestiary, model.level)
  const ratio = from > 0 ? expectedTotal(bestiary, level) / from : 1
  return mapAttributes(key => {
    const base = model.attributes[key]
    return base > 0 ? Math.max(1, Math.round(base * ratio)) : 0
  })
}

export function describeCombat(attributes: AttributeValues) {
  const strength = attributeBonus(attributes.frc)
  return {
    maxHp: Math.max(1, attributes.vit),
    maxEnr: attributes.enr,
    physicalDefense: strength,
    energyDefense: attributeBonus(attributes.res),
    unarmedDamage: `1d4 + ${Math.floor(strength / 2)}`,
  }
}
