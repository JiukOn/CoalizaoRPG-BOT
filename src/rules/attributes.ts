export const ATTRIBUTES = ['vit', 'dex', 'crm', 'frc', 'int', 'res', 'pre', 'enr'] as const

export type Attribute = (typeof ATTRIBUTES)[number]
export type AttributeValues = Record<Attribute, number>

const POINTS_BY_LEVEL = [25, 3, 2, 3, 2, 3, 2, 3, 2, 3]

export const MAX_LEVEL = POINTS_BY_LEVEL.length

export function mapAttributes(getValue: (key: Attribute) => number): AttributeValues {
  return Object.fromEntries(ATTRIBUTES.map(key => [key, getValue(key)])) as AttributeValues
}

export function totalPoints(level: number): number {
  return POINTS_BY_LEVEL.slice(0, level).reduce((sum, points) => sum + points, 0)
}

export function finalValue(base: number, multiplier: number, modifier: number): number {
  return base <= 0 ? 0 : base * multiplier + modifier
}

export function attributeBonus(value: number): number {
  return Math.trunc(value / 5)
}
