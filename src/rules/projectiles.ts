import { getEntityName } from '../../shared/utils/entityFormatting.js'
import type { Entity } from './entity.ts'
import { normalizeEquipment, resolveItem } from './equipment.ts'
import type { BagItem, EquipmentSlot, Item, ItemsById } from './equipment.ts'

export interface Projectile {
  id: string
  name: string
  damage: string
  modifications: string[]
}

type MaybeEntity = Entity | null | undefined

const HANDS: EquipmentSlot[] = ['Right Hand', 'Left Hand']
const PLAIN_BOW = 'simple_bow'
const ENERGY = 'energia'
const POISONED = 'rosas_forger'
const DEFAULT_DAMAGE = '1d4'

const bagOf = (entity: MaybeEntity) => (Array.isArray(entity?.inventory) ? entity.inventory as BagItem[] : [])
const amountOf = (item: BagItem) => Number(item.quantity ?? 1) || 0

export function findLauncher(entity: MaybeEntity, itemsById: ItemsById): { slot: EquipmentSlot; item: Item; range: number | null } | null {
  const worn = normalizeEquipment(entity?.equipment)
  for (const slot of HANDS) {
    const item = resolveItem(worn[slot], itemsById)
    const known = itemsById.get(item?.id ?? '')
    if (!item || item.dp === 0 || known?.type !== 'Arma' || known.damage) continue
    if (known.range || known.id === PLAIN_BOW) return { slot, item, range: Number.parseFloat(String(known.range)) || null }
  }
  return null
}

export function listProjectiles(entity: MaybeEntity, itemsById: ItemsById): (Projectile & { quantity: number })[] {
  return bagOf(entity).flatMap(entry => {
    const known = itemsById.get(entry.id ?? '')
    if (known?.type !== 'Projetil' || amountOf(entry) <= 0) return []
    return [{
      id: entry.id!,
      name: getEntityName(known.name),
      damage: known.damage || DEFAULT_DAMAGE,
      modifications: known.modifications ?? [],
      quantity: amountOf(entry),
    }]
  })
}

export function countLoaded(entity: MaybeEntity): number {
  const id = entity?.projectile?.id
  return bagOf(entity).filter(entry => entry.id === id).reduce((total, entry) => total + amountOf(entry), 0)
}

export function getLoaded(entity: MaybeEntity): Projectile | null {
  return entity?.projectile && countLoaded(entity) > 0 ? entity.projectile : null
}

export function isOutOfProjectiles(entity: MaybeEntity): boolean {
  return Boolean(entity?.projectile) && countLoaded(entity) === 0
}

export function spendProjectile(entity: Entity & { enr?: number }) {
  const loaded = getLoaded(entity)
  if (!loaded) return null
  let spent = false
  const inventory = bagOf(entity).flatMap(entry => {
    if (spent || entry.id !== loaded.id || amountOf(entry) <= 0) return [entry]
    spent = true
    return amountOf(entry) > 1 ? [{ ...entry, quantity: amountOf(entry) - 1 }] : []
  })
  const left = countLoaded({ ...entity, inventory })
  return {
    changes: { inventory, ...(loaded.id === ENERGY ? { enr: Math.max(0, (Number(entity.enr) || 0) - 1) } : {}) },
    message: [
      `gastou 1 ${loaded.name}, ${left === 1 ? 'resta 1' : `restam ${left}`}.`,
      loaded.id === POISONED && 'Se acertar, o alvo fica Envenenado.',
    ].filter(Boolean).join(' '),
  }
}
