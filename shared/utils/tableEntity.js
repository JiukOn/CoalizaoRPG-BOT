import { getEntityKind } from './entityKind.js'
import { getCurrentHp, getMaxEnr, getMaxHp } from './attributeRules.js'
import { parseDamageFormula } from './combatUtils.js'
import { getEntityName, getI18nText } from './entityFormatting.js'

const TYPE_BY_CATEGORY = { weapons: 'weapon', shields: 'shield', consumables: 'consumable' }

function prettifyId(id) {
  const text = String(id).replace(/_/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function toInventoryList(inventory, itemsById = new Map()) {
  if (Array.isArray(inventory)) return inventory
  if (!inventory || typeof inventory !== 'object') return []
  const list = new Map()
  for (const id of Object.values(inventory)) {
    if (typeof id !== 'string' || !id.trim()) continue
    const known = list.get(id)
    if (known) {
      known.quantity += 1
      continue
    }
    const item = itemsById.get(id)
    list.set(id, {
      id,
      name: item ? getEntityName(item.name) : prettifyId(id),
      weight: Number(item?.weight) || 0,
      quantity: 1,
      type: TYPE_BY_CATEGORY[item?.category] || 'misc',
      ...(item?.damage ? { damage: item.damage } : {}),
    })
  }
  return [...list.values()]
}

function findWeaponDamage(equipment, itemsById) {
  const damages = [equipment?.['Right Hand'], equipment?.['Left Hand']]
    .map(id => itemsById?.get(id)?.damage)
  return damages.find(parseDamageFormula) || ''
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
    const weaponDamage = findWeaponDamage(entity.equipment, itemsById)
    if (weaponDamage) next.weaponDamage = weaponDamage
  }
  return next
}
