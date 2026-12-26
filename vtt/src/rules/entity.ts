import type { AttributeValues } from './attributes.ts'
import type { AbilityUses } from './abilityUses.ts'
import type { ActiveEffect, TurnBlock } from './effects.ts'
import type { Equipment } from './equipment.ts'
import type { NearDeathState } from './nearDeath.ts'
import type { Projectile } from './projectiles.ts'
import type { StealthState } from './stealth.ts'

export type EntityKind = 'hero' | 'npc' | 'creature'

export interface Entity extends Partial<AttributeValues> {
  id?: string | number
  tableId?: string | number
  entityType?: string
  level?: number
  xp?: number
  hp?: number
  maxHp?: number
  vitMax?: number
  maxEnr?: number
  attributes?: Partial<AttributeValues>
  multipliers?: Partial<AttributeValues>
  tempModifiers?: Partial<AttributeValues>
  attributeLosses?: Partial<AttributeValues>
  defenseBonus?: number
  equipment?: Equipment
  weaponDamage?: string
  weaponModifications?: string[]
  nearDeath?: Partial<NearDeathState> | null
  effects?: ActiveEffect[]
  turnBlock?: TurnBlock | null
  stealth?: StealthState
  inventory?: unknown
  size?: unknown
  conditions?: string[]
  mountId?: string | number | null
  projectile?: Projectile | null
  abilityUses?: AbilityUses
  classId?: string
  species?: string
  speciesPrimary?: string
  tendencies?: unknown
  catchphrase?: string | object | null
}

type MaybeEntity = Entity | null | undefined

const KIND_BY_TYPE: Record<string, EntityKind> = {
  hero: 'hero',
  character: 'hero',
  ally: 'hero',
  npc: 'npc',
  creature: 'creature',
  enemy: 'creature',
}

export const KIND_TABLES = {
  hero: 'characters',
  npc: 'npcs',
  creature: 'creatures',
  ability: 'abilities',
  item: 'items',
} as const

export function getEntityKind(entity: MaybeEntity): EntityKind | null {
  if (!entity) return null
  const explicit = KIND_BY_TYPE[entity.entityType ?? '']
  if (explicit) return explicit
  if ('possibleBenefit' in entity || 'possibleHarm' in entity) return 'npc'
  if ('diet' in entity || 'coreSize' in entity || 'core' in entity) return 'creature'
  if (entity.classId || entity.speciesPrimary || entity.species || entity.tendencies) return 'hero'
  return null
}

export function isSameRecord(a: MaybeEntity, b: MaybeEntity): boolean {
  if (!a || !b || a.id == null || b.id == null) return false
  return String(a.id) === String(b.id) && getEntityKind(a) === getEntityKind(b)
}
