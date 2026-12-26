import { getCurrentHp, getMaxEnr, getMaxHp } from './attributes.ts'
import { getEntityKind, type Entity } from './entity.ts'
import { findEquippedWeapon, normalizeEquipment, type ItemsById } from './equipment.ts'
import { toInventoryList } from './items.ts'
import { getEntityName, getI18nText } from './text.ts'

type Vitals = Entity & { enr?: number }
type Named = Vitals & { name?: unknown, surname?: unknown }

export function withVitals<T extends Vitals>(entity: T) {
  const maxEnr = getMaxEnr(entity)
  return { ...entity, maxHp: getMaxHp(entity), maxEnr, hp: getCurrentHp(entity), enr: entity.enr ?? maxEnr }
}

export function toTableEntity<T extends Named>(entity: T, itemsById?: ItemsById) {
  const named = {
    ...entity,
    name: getEntityName(entity.name),
    ...(entity.surname && typeof entity.surname === 'object' ? { surname: getI18nText(entity.surname) } : {}),
  }
  if (getEntityKind(entity) !== 'hero') return named
  const hero = { ...named, inventory: toInventoryList(entity.inventory, itemsById) }
  if (!entity.attributes) return hero
  const weapon = findEquippedWeapon(entity.equipment, itemsById)?.weapon
  return {
    ...withVitals(hero),
    equipment: normalizeEquipment(entity.equipment),
    ...(weapon ? { weaponDamage: String(weapon.damage), weaponModifications: weapon.modifications ?? [] } : {}),
  }
}
