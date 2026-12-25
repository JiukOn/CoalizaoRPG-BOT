import { getEntityName } from '../../shared/utils/entityFormatting.js'
import { toInventoryItem } from '../../shared/utils/itemTypes.js'
import { getCurrentHp, getMaxEnr, getMaxHp, mapAttributes } from './attributes.ts'
import type { Attribute } from './attributes.ts'
import type { Entity } from './entity.ts'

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

export function isBroken(item: Item | string | null | undefined): boolean {
  return typeof item === 'object' && item?.dp === 0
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
    if (weapon && !isBroken(weapon) && parseDamageFormula(weapon.damage)) return { slot, weapon }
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

export interface BagItem extends Item {
  quantity?: number
}

export type Wearer = Entity & { equipment?: Equipment | null, inventory?: BagItem[] | null }

function takeFromBag(bag: BagItem[], item: BagItem): BagItem[] {
  const index = bag.includes(item) ? bag.indexOf(item) : bag.findIndex(entry => entry.id === item.id)
  if (index === -1) return bag
  const left = (Number(bag[index]!.quantity) || 1) - 1
  return left > 0 ? bag.with(index, { ...bag[index]!, quantity: left }) : bag.toSpliced(index, 1)
}

function isWorn(item: Item): boolean {
  return item.dp != null && item.dp !== item.dpMax
}

function putInBag(bag: BagItem[], worn: Item | string, itemsById: ItemsById): BagItem[] {
  const id = typeof worn === 'string' ? worn : worn.id
  const isPlain = typeof worn === 'string' || (!worn.modifications?.length && !isWorn(worn))
  const index = isPlain ? bag.findIndex(entry => entry.id === id && !entry.modifications?.length && !isWorn(entry)) : -1
  if (index !== -1) return bag.with(index, { ...bag[index]!, quantity: (Number(bag[index]!.quantity) || 1) + 1 })
  if (typeof worn === 'object') return [...bag, { ...worn, quantity: 1 }]
  const item = itemsById.get(worn)
  return [...bag, item ? toInventoryItem(item) : { id: worn, name: worn, quantity: 1 }]
}

function itemStat(item: Item | string | null | undefined, key: Attribute, itemsById: ItemsById): number {
  if (!item || isBroken(item)) return 0
  const known = itemsById.get(typeof item === 'string' ? item : item.id ?? '') ?? (typeof item === 'object' ? item : null)
  return Number((known?.stats as Partial<Record<Attribute, number>> | undefined)?.[key]) || 0
}

export function replaceWorn(wearer: Wearer, slot: EquipmentSlot, next: Item | null, itemsById: ItemsById) {
  const worn = normalizeEquipment(wearer.equipment)[slot]
  const changes = {
    ...changeEquipment(wearer.equipment, slot, next, itemsById),
    tempModifiers: mapAttributes(key => (
      (Number(wearer.tempModifiers?.[key]) || 0) - itemStat(worn, key, itemsById) + itemStat(next, key, itemsById)
    )),
  }
  const dressed = { ...wearer, ...changes } as Wearer
  const maxHp = getMaxHp(dressed)
  const maxEnr = getMaxEnr(dressed)
  return {
    ...changes,
    maxHp,
    hp: Math.min(getCurrentHp(wearer), maxHp),
    maxEnr,
    enr: Math.min(Number(wearer.enr ?? maxEnr), maxEnr),
  }
}

export function swapEquipment(wearer: Wearer, slot: EquipmentSlot, item: BagItem | null, itemsById: ItemsById) {
  const worn = normalizeEquipment(wearer.equipment)[slot]
  const bag = item ? takeFromBag(wearer.inventory ?? [], item) : wearer.inventory ?? []
  return {
    ...replaceWorn(wearer, slot, item ? { ...item, quantity: 1 } : null, itemsById),
    inventory: worn ? putInBag(bag, worn, itemsById) : bag,
  }
}

export function changeOutfit<T extends Wearer>(wearer: T, outfit: Equipment, itemsById: ItemsById): T {
  const wanted = normalizeEquipment(outfit)
  const dressed = EQUIPMENT_SLOTS.reduce((current, { key }) => {
    const next = wanted[key]
    if ((normalizeEquipment(current.equipment)[key] ?? null) === (next ?? null)) return current
    const known = typeof next === 'string' ? itemsById.get(next) : undefined
    const item = known ? toInventoryItem(known) : resolveItem(next)
    return { ...current, ...swapEquipment(current, key, item as BagItem | null, itemsById) }
  }, wearer)
  if (dressed === wearer) return wearer
  return { ...dressed, hp: wearer.hp == null ? wearer.hp : dressed.hp, enr: wearer.enr == null ? wearer.enr : dressed.enr }
}
