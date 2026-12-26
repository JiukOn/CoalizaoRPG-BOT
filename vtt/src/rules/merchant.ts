import type { BagItem, Item } from './equipment.ts'
import { isCommonLoot, toInventoryItem } from './items.ts'
import { CURRENCY, getMoney, refusePrice, setMoney } from './money.ts'

export type ShopId = 'weaponsmith' | 'tailor' | 'general'

export interface Shop {
  id: ShopId
  name: string
  desc: string
  items: ReturnType<typeof toInventoryItem>[]
}

type Customer = { inventory?: unknown } | null | undefined

type Trade = { refusal: string } | { message: string, changes: ReturnType<typeof setMoney> & { inventory: BagItem[] } }

const SHOPS: { id: ShopId, name: string, desc: string, categories: string[] }[] = [
  { id: 'weaponsmith', name: 'Ferreiro', desc: 'Armas e escudos.', categories: ['weapons', 'shields'] },
  { id: 'tailor', name: 'Alfaiate', desc: 'Vestimentas para todas as partes do corpo.', categories: ['vestments'] },
  { id: 'general', name: 'Feirante', desc: 'Itens diversos, mágicos, remédios, poções e Livros H.', categories: ['general', 'consumables', 'materials'] },
]

const SELL_RATE = 0.5
const UNKNOWN_COST = 20

export function buildShops(items: Item[]): Shop[] {
  return SHOPS.map(({ categories, ...shop }) => ({
    ...shop,
    items: items
      .filter(item => categories.includes(String(item.category)) && isCommonLoot(item) && Number(item.price) > 0)
      .map(toInventoryItem)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  }))
}

const bagOf = (customer: Customer): BagItem[] => (Array.isArray(customer?.inventory) ? customer.inventory : [])
const amountOf = (item: BagItem) => Number(item.quantity) || 1

const isSamePlainItem = (item: Item) => (entry: BagItem) =>
  entry.id === item.id && !entry.modifications?.length && !item.modifications?.length && entry.dp == null

export function getSellValue(item: Item): number {
  return Math.max(1, Math.floor((Number(item.cost) || UNKNOWN_COST) * SELL_RATE))
}

export function buyItem(customer: Customer, item: BagItem): Trade {
  const cost = Number(item.cost) || 0
  const refusal = refusePrice(customer, item.name, cost)
  if (refusal) return { refusal }
  const bag = bagOf(customer)
  const index = bag.findIndex(isSamePlainItem(item))
  const owned = bag[index]
  const inventory = owned ? bag.with(index, { ...owned, quantity: amountOf(owned) + 1 }) : [...bag, { ...item }]
  return { changes: { ...setMoney(getMoney(customer) - cost), inventory }, message: `comprou **${item.name}** por ${cost} ${CURRENCY}.` }
}

export function sellItem(customer: Customer, index: number): Trade {
  const bag = bagOf(customer)
  const item = bag[index]
  if (!item) return { refusal: 'Esse item não está mais na sua mochila.' }
  const value = getSellValue(item)
  const inventory = amountOf(item) > 1 ? bag.with(index, { ...item, quantity: amountOf(item) - 1 }) : bag.toSpliced(index, 1)
  return { changes: { ...setMoney(getMoney(customer) + value), inventory }, message: `vendeu **${item.name}** por ${value} ${CURRENCY}.` }
}
