import { getEntityName } from './entityFormatting.js'

export const EQUIPMENT_SLOTS = [
  { key: 'Head', label: 'Cabeça', type: 'Vestimenta - Cabeça' },
  { key: 'Face', label: 'Rosto', type: 'Vestimenta - Rosto' },
  { key: 'Neck', label: 'Pescoço', type: 'Vestimenta - Pescoço' },
  { key: 'Chest', label: 'Corpo', type: 'Vestimenta - Corpo' },
  { key: 'Back', label: 'Costas', type: 'Vestimenta - Costas' },
  { key: 'Right Hand', label: 'Mão direita', type: 'Arma' },
  { key: 'Left Hand', label: 'Mão esquerda', type: 'Escudo' },
  { key: 'Hand Accessories', label: 'Acessório das mãos', type: 'Vestimenta - Mãos / Acessório das Mãos' },
  { key: 'Legs', label: 'Pernas', type: 'Vestimenta - Perna' },
  { key: 'Feet', label: 'Pés', type: 'Vestimenta - Pé' },
]

const OLD_KEYS = {
  mainHand: 'Right Hand', offHand: 'Left Hand', armor: 'Chest', accessory: 'Hand Accessories',
  cabeca: 'Head', rosto: 'Face', pescoco: 'Neck', corpo: 'Chest', costas: 'Back',
  maoDireita: 'Right Hand', maoEsquerda: 'Left Hand', acessoriosMaos: 'Hand Accessories',
  pernas: 'Legs', pes: 'Feet', Torso: 'Chest', Hands: 'Hand Accessories',
}

const SLOT_BY_TYPE = {
  ...Object.fromEntries(EQUIPMENT_SLOTS.map(slot => [slot.type, slot.key])),
  'Vestimenta - Acessório das Mãos': 'Hand Accessories',
  weapon: 'Right Hand',
  shield: 'Left Hand',
  armor: 'Chest',
  accessory: 'Hand Accessories',
}

const HANDS = ['Right Hand', 'Left Hand']
const DAMAGE = /^\s*\d+d(4|20)\s*([+-]\s*\d+)?\s*$/i

export function normalizeEquipment(equipment) {
  const next = {}
  for (const [key, value] of Object.entries(equipment || {})) {
    if (!OLD_KEYS[key] && value) next[key] = value
  }
  for (const [key, value] of Object.entries(equipment || {})) {
    if (OLD_KEYS[key] && value) next[OLD_KEYS[key]] = value
  }
  return next
}

export function resolveItem(value, itemsById) {
  if (!value) return null
  if (typeof value === 'object') return value
  const item = itemsById?.get(value)
  return item ? { ...item, name: getEntityName(item.name) } : { id: value, name: String(value) }
}

export function findItemSlot(item, itemsById) {
  const type = itemsById?.get(item?.id)?.type || item?.type
  return SLOT_BY_TYPE[type] || null
}

export function findEquippedWeapon(equipment, itemsById) {
  const worn = normalizeEquipment(equipment)
  for (const slot of HANDS) {
    const weapon = resolveItem(worn[slot], itemsById)
    if (DAMAGE.test(weapon?.damage || '')) return { slot, weapon }
  }
  return null
}

export function changeEquipment(equipment, slot, item, itemsById) {
  const next = normalizeEquipment(equipment)
  if (item) next[slot] = item
  else delete next[slot]
  const found = findEquippedWeapon(next, itemsById)
  return {
    equipment: next,
    weaponDamage: found?.weapon.damage || '',
    weaponModifications: found?.weapon.modifications || [],
  }
}
