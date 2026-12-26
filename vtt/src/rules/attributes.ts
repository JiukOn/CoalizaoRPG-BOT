import { bonusDe, valorFinalDe } from '@coalizao/compartilhado/atributos.ts'
import { getEffectLoss } from './effects.ts'
import { getEntityKind } from './entity.ts'
import type { Entity } from './entity.ts'

export const ATTRIBUTE_KEYS = ['vit', 'dex', 'crm', 'frc', 'int', 'res', 'pre', 'enr'] as const

export type Attribute = (typeof ATTRIBUTE_KEYS)[number]
export type AttributeValues = Record<Attribute, number>

type MaybeEntity = Entity | null | undefined

export const ATTRIBUTES: { key: Attribute; name: string; abbr: string; description: string }[] = [
  { key: 'vit', name: 'Vitalidade', abbr: 'VIT', description: 'Chama da vida, resistência a danos e doenças' },
  { key: 'dex', name: 'Destreza', abbr: 'DEX', description: 'Agilidade, esquiva, movimentação' },
  { key: 'crm', name: 'Carisma', abbr: 'CRM', description: 'Influência, persuasão, leitura emocional' },
  { key: 'frc', name: 'Força', abbr: 'FRC', description: 'Poder físico bruto, empunhadura' },
  { key: 'int', name: 'Inteligência', abbr: 'INT', description: 'Raciocínio, estratégia, aprendizado' },
  { key: 'res', name: 'Resiliência', abbr: 'RES', description: 'Defesa mental e espiritual' },
  { key: 'pre', name: 'Precisão', abbr: 'PRE', description: 'Mira, coordenação fina, percepção' },
  { key: 'enr', name: 'Energia', abbr: 'ENR', description: 'Poder primordial, capacidade energética' },
]

const toNumber = (value: unknown): number => Number(value) || 0

export function mapAttributes(getValue: (key: Attribute) => number): AttributeValues {
  return Object.fromEntries(ATTRIBUTE_KEYS.map(key => [key, getValue(key)])) as AttributeValues
}

export function calculateFinalValue(base: unknown, multiplier: unknown = 1, modifier: unknown = 0): number {
  return valorFinalDe(toNumber(base), toNumber(multiplier), toNumber(modifier))
}

export function getBonus(finalValue: unknown): number {
  return bonusDe(toNumber(finalValue))
}

export function getFinalAttribute(entity: MaybeEntity, key: Attribute): number {
  if (!entity) return 0
  const value = calculateFinalValue(
    entity.attributes?.[key] ?? entity[key],
    entity.multipliers?.[key] ?? 1,
    entity.tempModifiers?.[key],
  )
  if (value === 0) return 0 - toNumber(entity.attributeLosses?.[key]) - Math.max(0, getEffectLoss(entity, key))
  return value - toNumber(entity.attributeLosses?.[key]) - getEffectLoss(entity, key)
}

export function getFinalAttributes(entity: MaybeEntity): AttributeValues {
  return mapAttributes(key => getFinalAttribute(entity, key))
}

export function getAttributeBonus(entity: MaybeEntity, key: Attribute): number {
  return getBonus(getFinalAttribute(entity, key))
}

export function getMaxHp(entity: MaybeEntity): number {
  const fromVitality = Math.max(0, Math.floor(getFinalAttribute(entity, 'vit')))
  if (getEntityKind(entity) === 'hero' && entity?.attributes) return fromVitality
  return entity?.maxHp ?? entity?.vitMax ?? fromVitality
}

export function getCurrentHp(entity: MaybeEntity): number {
  return toNumber(entity?.hp ?? getMaxHp(entity))
}

export function getMaxEnr(entity: MaybeEntity): number {
  if (getEntityKind(entity) === 'hero' && entity?.attributes) {
    return Math.max(0, Math.floor(getFinalAttribute(entity, 'enr')))
  }
  return entity?.maxEnr ?? 20
}
