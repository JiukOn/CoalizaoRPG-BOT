import { getInventoryType } from './itemTypes.js'
import { getEntityKind } from '../../src/rules/entity.ts'
import { getCurrentHp, getMaxEnr, getMaxHp } from '../../src/rules/attributes.ts'
import { findEquippedWeapon, normalizeEquipment } from '../../src/rules/equipment.ts'
import { getEntityName, getI18nText } from './entityFormatting.js'

function prettifyId(id) {
  const text = String(id).replace(/_/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function toInventoryList(inventory, itemsById = new Map()) {
  if (Array.isArray(inventory)) return inventory
  if (!inventory || typeof inventory !== 'object') return []
  const list = new Map()
  for (const entry of Object.values(inventory)) {
    const id = typeof entry === 'string' ? entry : entry?.id
    if (typeof id !== 'string' || !id.trim()) continue
    const quantity = Math.max(1, Number(entry.quantity) || 1)
    const known = list.get(id)
    if (known) {
      known.quantity += quantity
      continue
    }
    const item = itemsById.get(id)
    list.set(id, {
      id,
      name: item ? getEntityName(item.name) : prettifyId(id),
      weight: Number(item?.weight) || 0,
      quantity,
      type: getInventoryType(item),
      ...(item?.damage ? { damage: item.damage } : {}),
      ...(item?.modifications?.length ? { modifications: item.modifications } : {}),
    })
  }
  return [...list.values()]
}

export function toTableEntity(entity, itemsById) {
  if (!entity) return entity
  const next = { ...entity }
  if (typeof entity.name !== 'string') next.name = getEntityName(entity.name)
  if (entity.surname && typeof entity.surname === 'object') next.surname = getI18nText(entity.surname)
  if (getEntityKind(entity) === 'hero' && !Array.isArray(entity.inventory)) {
    next.inventory = toInventoryList(entity.inventory, itemsById)
  }
  if (getEntityKind(entity) === 'hero' && entity.attributes) {
    next.maxHp = getMaxHp(entity)
    next.hp = getCurrentHp(entity)
    next.maxEnr = getMaxEnr(entity)
    next.enr = entity.enr ?? next.maxEnr
    next.equipment = normalizeEquipment(entity.equipment)
    const weapon = findEquippedWeapon(entity.equipment, itemsById)?.weapon
    if (weapon) {
      next.weaponDamage = weapon.damage
      next.weaponModifications = weapon.modifications || []
    }
  }
  return next
}
