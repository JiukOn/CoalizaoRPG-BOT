import type { Entity } from './entity.ts'

const COMPASS = 'compass'
const WORST_METERS = 4
const WORST_KILOMETERS = 1

const isGoodRoll = (d4: number) => d4 >= 3

export function movementRange(dexBonus: number) {
  return { sureMeters: WORST_METERS, bestMeters: Math.max(WORST_METERS, dexBonus * 4) }
}

export function shortMovement(d4: number, dexBonus: number): number {
  const { sureMeters, bestMeters } = movementRange(dexBonus)
  return isGoodRoll(d4) ? bestMeters : sureMeters
}

export function getTravelBonus(entity: Entity): number {
  const bag = Array.isArray(entity.inventory) ? entity.inventory as { id?: string }[] : []
  return bag.some(({ id }) => id === COMPASS) ? 1 : 0
}

export function longMovement(d4: number, dexBonus: number, extra = 0): number {
  return (isGoodRoll(d4) ? Math.max(WORST_KILOMETERS, dexBonus) : WORST_KILOMETERS) + extra
}

export function groupMovement(d4: number, dexBonuses: number[], extra = 0) {
  const bonus = isGoodRoll(d4) ? Math.max(...dexBonuses) : Math.min(...dexBonuses)
  return {
    meters: Math.max(WORST_METERS, bonus * 4),
    kilometers: Math.max(WORST_KILOMETERS, bonus) + extra,
  }
}
