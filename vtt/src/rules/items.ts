import type { BagItem, Item } from './equipment.ts'
import { getEntityName, getI18nText, readableId, simplify } from './text.ts'

type MaybeItem = Item | null | undefined

const GROUP_BY_TYPE = {
  arma: 'arma',
  escudo: 'escudo',
  vestimenta: 'vestimenta',
  projetil: 'projetil',
  consumivel: 'consumivel',
  veneno: 'veneno',
  ferramenta: 'ferramenta',
  material: 'material',
  'item magico': 'magico',
} as const

export type ItemGroup = (typeof GROUP_BY_TYPE)[keyof typeof GROUP_BY_TYPE] | 'diverso'

const TYPE_BY_CATEGORY: Record<string, string> = { weapons: 'weapon', shields: 'shield', consumables: 'consumable' }
const NEVER_LOOT = ['mito', 'sentimental']

export function getItemGroup(item: object | null | undefined): ItemGroup {
  const { type: ownType } = (item ?? {}) as { type?: unknown }
  const type = simplify(getI18nText(ownType).split(' - ')[0])
  return Object.hasOwn(GROUP_BY_TYPE, type) ? GROUP_BY_TYPE[type as keyof typeof GROUP_BY_TYPE] : 'diverso'
}

export function getInventoryType(item: MaybeItem): string {
  return TYPE_BY_CATEGORY[String(item?.category)] ?? 'misc'
}

export function isCommonLoot(item: MaybeItem): boolean {
  return !NEVER_LOOT.includes(String(item?.rarity))
}

export function toInventoryItem(item: Item) {
  return {
    id: item.id,
    name: getEntityName(item.name),
    type: getInventoryType(item),
    weight: Number(item.weight) || 0,
    quantity: 1,
    rarity: item.rarity,
    cost: Number(item.price) || 0,
    ...(item.damage ? { damage: item.damage } : {}),
    ...(item.defense ? { defense: item.defense } : {}),
    ...(item.modifications?.length ? { modifications: item.modifications } : {}),
  }
}

function toListedItem(id: string, quantity: number, item: Item | undefined): BagItem {
  return {
    id,
    name: item ? getEntityName(item.name) : readableId(id),
    weight: Number(item?.weight) || 0,
    quantity,
    type: getInventoryType(item),
    ...(item?.damage ? { damage: item.damage } : {}),
    ...(item?.modifications?.length ? { modifications: item.modifications } : {}),
  }
}

export function toInventoryList(inventory: unknown, itemsById: ReadonlyMap<string, Item> = new Map()): BagItem[] {
  if (Array.isArray(inventory)) return inventory
  if (!inventory || typeof inventory !== 'object') return []
  const quantities = new Map<string, number>()
  for (const entry of Object.values(inventory as Record<string, string | BagItem | null>)) {
    const id = typeof entry === 'string' ? entry : entry?.id
    if (typeof id !== 'string' || !id.trim()) continue
    const quantity = typeof entry === 'string' ? 1 : Math.max(1, Number(entry?.quantity) || 1)
    quantities.set(id, (quantities.get(id) ?? 0) + quantity)
  }
  return [...quantities].map(([id, quantity]) => toListedItem(id, quantity, itemsById.get(id)))
}
