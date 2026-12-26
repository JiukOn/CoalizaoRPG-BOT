import { getAbilityName, listAbilities } from '../../shared/utils/abilityCatalog.js'
import { rollDice } from './dice.ts'
import { setDurability } from './durability.ts'
import type { WornItem } from './durability.ts'
import { canAct } from './effects.ts'
import type { Entity } from './entity.ts'
import type { ItemsById } from './equipment.ts'
import { isUnconscious } from './nearDeath.ts'
import { randomInt } from './random.ts'

const MAINTENANCE = 'maintenance_skill'
const FORGE = 'forge_skill'
const MAINTENANCE_LIMIT = 7

export type RepairAbility = typeof MAINTENANCE | typeof FORGE

const FORGE_LIMIT = 4
const PRICE_PER_POINT = 5

export const REPAIR_NAMES = [MAINTENANCE, FORGE].map(id => getAbilityName(id)).join(' ou ')

export function getRepairAbilities(entity: Entity & { abilities?: unknown }): RepairAbility[] {
  if (isUnconscious(entity) || !canAct(entity)) return []
  const known = new Set(listAbilities(entity.abilities).map((ability: { id: string }) => ability.id))
  return ([MAINTENANCE, FORGE] as const).filter(id => known.has(id))
}

export function getHighestPrice({ dp, dpMax }: WornItem, ability: RepairAbility): number {
  return PRICE_PER_POINT * Math.min(dpMax - dp, ability === FORGE ? FORGE_LIMIT : dpMax)
}

export function repairItem(entity: Entity, worn: WornItem, itemsById: ItemsById, ability: RepairAbility) {
  if (ability === MAINTENANCE) {
    const roll = randomInt(1, 12, Math.random)
    const passed = roll > MAINTENANCE_LIMIT
    return {
      price: passed ? PRICE_PER_POINT * (worn.dpMax - worn.dp) : 0,
      changes: setDurability(entity, worn, passed ? worn.dpMax : 0, itemsById),
      message: `Manutenção, 1d12 = ${roll}: ${worn.item.name} ${passed ? `fica como novo (${worn.dpMax}/${worn.dpMax})` : 'quebra'}.`,
    }
  }
  const dp = Math.min(worn.dpMax, worn.dp + rollDice(1, 4)[0]!)
  return {
    price: PRICE_PER_POINT * (dp - worn.dp),
    changes: setDurability(entity, worn, dp, itemsById),
    message: `Forja: ${worn.item.name} recupera ${dp - worn.dp} de durabilidade (${dp}/${worn.dpMax}).`,
  }
}
