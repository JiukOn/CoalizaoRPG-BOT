import { getEntityName } from '../../shared/utils/entityFormatting.js'

export interface Item {
  id?: string
  name?: string | object
  type?: string
  damage?: string | null
  modifications?: string[]
  [key: string]: unknown
}

export type Equipment = Record<string, Item | string | null | undefined>
export type ItemsById = ReadonlyMap<string, Item>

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
] as const

export type EquipmentSlot = (typeof EQUIPMENT_SLOTS)[number]['key']

const OLD_KEYS: Record<string, EquipmentSlot> = {
  mainHand: 'Right Hand', offHand: 'Left Hand', armor: 'Chest', accessory: 'Hand Accessories',
  cabeca: 'Head', rosto: 'Face', pescoco: 'Neck', corpo: 'Chest', costas: 'Back',
  maoDireita: 'Right Hand', maoEsquerda: 'Left Hand', acessoriosMaos: 'Hand Accessories',
  pernas: 'Legs', pes: 'Feet', Torso: 'Chest', Hands: 'Hand Accessories',
}

const SLOT_BY_TYPE: Record<string, EquipmentSlot> = {
  ...Object.fromEntries(EQUIPMENT_SLOTS.map(slot => [slot.type, slot.key])),
  'Vestimenta - Acessório das Mãos': 'Hand Accessories',
  weapon: 'Right Hand',
  shield: 'Left Hand',
  armor: 'Chest',
  accessory: 'Hand Accessories',
}

const HANDS: EquipmentSlot[] = ['Right Hand', 'Left Hand']
const DAMAGE = /^\s*(\d+)d(4|20)\s*(?:([+-])\s*(\d+))?\s*$/i
const MAX_DICE = 20

export function parseDamageFormula(formula: unknown) {
  const match = DAMAGE.exec(String(formula || ''))
  if (!match) return null
  const [, count, faces, sign, amount] = match
  return {
    count: Math.min(MAX_DICE, Number(count)),
    faces: Number(faces),
    modifier: amount ? Number(`${sign}${amount}`) : 0,
  }
}

export function normalizeEquipment(equipment: Equipment | null | undefined): Equipment {
  const worn = Object.entries(equipment ?? {}).filter(([, value]) => value)
  return Object.fromEntries([
    ...worn.filter(([key]) => !OLD_KEYS[key]),
    ...worn.filter(([key]) => OLD_KEYS[key]).map(([key, value]) => [OLD_KEYS[key], value]),
  ])
}

export function resolveItem(value: Item | string | null | undefined, itemsById?: ItemsById): Item | null {
  if (!value) return null
  if (typeof value === 'object') return value
  const item = itemsById?.get(value)
  return item ? { ...item, name: getEntityName(item.name) } : { id: value, name: value }
}

export function findItemSlot(item: Item | null | undefined, itemsById?: ItemsById): EquipmentSlot | null {
  const type = itemsById?.get(item?.id ?? '')?.type || item?.type
  return SLOT_BY_TYPE[type ?? ''] ?? null
}

export function findEquippedWeapon(equipment: Equipment | null | undefined, itemsById?: ItemsById) {
  const worn = normalizeEquipment(equipment)
  for (const slot of HANDS) {
    const weapon = resolveItem(worn[slot], itemsById)
    if (weapon && weapon.dp !== 0 && parseDamageFormula(weapon.damage)) return { slot, weapon }
  }
  return null
}

export function changeEquipment(
  equipment: Equipment | null | undefined,
  slot: EquipmentSlot,
  item: Item | string | null,
  itemsById?: ItemsById,
) {
  const next = normalizeEquipment(equipment)
  if (item) next[slot] = item
  else delete next[slot]
  const weapon = findEquippedWeapon(next, itemsById)?.weapon
  return {
    equipment: next,
    weaponDamage: weapon?.damage ?? '',
    weaponModifications: weapon?.modifications ?? [],
  }
}
