import { getAttributeBonus, getCurrentHp } from './attributes.ts'
import { rollDice } from './dice.ts'
import { hasEffect } from './effects.ts'
import { getEntityKind } from './entity.ts'
import type { Entity } from './entity.ts'

export interface NearDeathState {
  turns: number
  cared: boolean
  resisted: boolean
}

type MaybeEntity = Entity | null | undefined

const LIMIT_WITHOUT_CARE = 2
const LIMIT_WITH_CARE = 3
const LIMIT_WITH_RESISTANCE = 4

function limitOf({ cared, resisted }: NearDeathState): number {
  if (resisted) return LIMIT_WITH_RESISTANCE
  return cared ? LIMIT_WITH_CARE : LIMIT_WITHOUT_CARE
}

function toState({ turns, cared, resisted }: NearDeathState): NearDeathState {
  return { turns, cared, resisted }
}

export function isUnconscious(entity: MaybeEntity): boolean {
  return getEntityKind(entity) === 'hero' && getCurrentHp(entity) <= 0 && !hasEffect(entity, 'undead')
}

export function getNearDeath(entity: MaybeEntity) {
  if (!isUnconscious(entity)) return null
  const state = { turns: 0, cared: false, resisted: false, ...entity?.nearDeath }
  const limit = limitOf(state)
  return { ...state, limit, atLimit: state.turns >= limit }
}

export function passNearDeathTurn(entity: MaybeEntity): NearDeathState | null {
  const current = getNearDeath(entity)
  if (!current) return null
  return toState({ ...current, turns: Math.min(LIMIT_WITH_RESISTANCE, current.turns + 1) })
}

export function setNearDeathCare(entity: MaybeEntity, cared: boolean): NearDeathState | null {
  const current = getNearDeath(entity)
  return current ? toState({ ...current, cared }) : null
}

export function rollNearDeathResistance(entity: MaybeEntity) {
  const current = getNearDeath(entity)
  if (!current) return null
  const roll = rollDice(1, 20)[0]!
  const bonus = getAttributeBonus(entity, 'res')
  return {
    roll,
    bonus,
    total: roll + bonus,
    resisted: roll === 20,
    nearDeath: toState({ ...current, resisted: current.resisted || roll === 20 }),
  }
}

export function clearNearDeathOnHeal<T extends { hp?: unknown }>(updates: T): T | (T & { nearDeath: null }) {
  return Number(updates?.hp) > 0 ? { ...updates, nearDeath: null } : updates
}
