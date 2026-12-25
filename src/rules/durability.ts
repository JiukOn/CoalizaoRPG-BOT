import type { AttackType } from './combat.ts'
import { rollDice } from './dice.ts'
import type { Entity } from './entity.ts'
import { EQUIPMENT_SLOTS, changeEquipment, findEquippedWeapon, normalizeEquipment, resolveItem } from './equipment.ts'
import type { EquipmentSlot, Item, ItemsById } from './equipment.ts'
import { pickOne } from './random.ts'

interface InventoryItem {
  id?: string
  [key: string]: unknown
}

export interface WornItem {
  slot: EquipmentSlot
  item: Item
  dp: number
  dpMax: number
}

interface Attack {
  attackType: AttackType
  attackRoll: number
  hit: boolean
}

function readDurability(slot: EquipmentSlot, item: Item | null, itemsById: ItemsById): WornItem | null {
  const dpMax = Number(item?.dpMax ?? itemsById.get(item?.id ?? '')?.dpMax) || 0
  if (!item || dpMax <= 0) return null
  return { slot, item, dpMax, dp: Math.min(dpMax, Number(item.dp ?? dpMax)) }
}

export function getWornItems(entity: Entity, itemsById: ItemsById): WornItem[] {
  const worn = normalizeEquipment(entity.equipment)
  return EQUIPMENT_SLOTS
    .map(({ key }) => readDurability(key, resolveItem(worn[key], itemsById), itemsById))
    .filter(entry => entry !== null)
}

function setDurability(entity: Entity, { slot, item, dpMax }: WornItem, dp: number, itemsById: ItemsById) {
  const inventory = Array.isArray(entity.inventory) ? entity.inventory as InventoryItem[] : null
  return {
    ...changeEquipment(entity.equipment, slot, { ...item, dp, dpMax }, itemsById),
    ...(inventory?.some(entry => entry.id === item.id)
      ? { inventory: inventory.map(entry => (entry.id === item.id ? { ...entry, dp, dpMax } : entry)) }
      : {}),
  }
}

export function wearItem(entity: Entity, worn: WornItem, itemsById: ItemsById) {
  const loss = rollDice(1, 4)[0]!
  const dp = Math.max(0, worn.dp - loss)
  return {
    changes: setDurability(entity, worn, dp, itemsById),
    message: `${worn.item.name} perde ${loss} de durabilidade (${dp}/${worn.dpMax})${dp === 0 ? ' e quebra' : ''}.`,
  }
}

export function repairItem(entity: Entity, worn: WornItem, itemsById: ItemsById) {
  const gain = rollDice(1, 4)[0]!
  const dp = Math.min(worn.dpMax, worn.dp + gain)
  return {
    changes: setDurability(entity, worn, dp, itemsById),
    message: `${worn.item.name} recupera ${dp - worn.dp} de durabilidade (${dp}/${worn.dpMax}).`,
  }
}

export function wearAttackerWeapon(attacker: Entity, { attackType, attackRoll }: Attack, itemsById: ItemsById) {
  if (attackRoll !== 1 || attackType === 'magic') return null
  const slot = findEquippedWeapon(attacker.equipment, itemsById)?.slot
  const worn = getWornItems(attacker, itemsById).find(entry => entry.slot === slot)
  return worn ? wearItem(attacker, worn, itemsById) : null
}

export function wearDefenderGear(defender: Entity, { attackRoll, hit }: Attack, itemsById: ItemsById) {
  if (attackRoll !== 20 || !hit) return null
  const weaponSlot = findEquippedWeapon(defender.equipment, itemsById)?.slot
  const gear = getWornItems(defender, itemsById).filter(entry => entry.slot !== weaponSlot && entry.dp > 0)
  const shield = gear.find(entry => entry.slot === 'Left Hand' || entry.slot === 'Right Hand')
  const target = shield ?? pickOne(gear, Math.random)
  return target ? wearItem(defender, target, itemsById) : null
}
