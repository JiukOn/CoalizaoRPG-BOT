import { isCommonLoot, toInventoryItem } from './itemTypes.js'

const SHOPS = {
  weaponsmith: { name: 'Ferreiro', desc: 'Armas e escudos.', categories: ['weapons', 'shields'] },
  tailor: { name: 'Alfaiate', desc: 'Vestimentas para todas as partes do corpo.', categories: ['vestments'] },
  general: { name: 'Feirante', desc: 'Itens diversos, mágicos e ferramentas.', categories: ['general'] },
}

export function buildMerchantCatalogs(items) {
  return Object.fromEntries(Object.entries(SHOPS).map(([id, { categories, ...shop }]) => [id, {
    id,
    ...shop,
    items: items
      .filter(item => categories.includes(item.category) && isCommonLoot(item) && item.price > 0)
      .map(toInventoryItem)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  }]))
}

const SELL_RATE = 0.5
const UNKNOWN_COST = 20

const moneyOf = entity => Number(entity?.money ?? entity?.credits) || 0
const bagOf = entity => (Array.isArray(entity?.inventory) ? entity.inventory : [])
const amountOf = item => Number(item.quantity) || 1
const refuse = message => ({ success: false, message, changes: {} })

const withMoney = (money, inventory) => ({ money, credits: money, inventory })

const isSamePlainItem = item => entry => entry.id === item.id && !entry.modifications?.length && !item.modifications?.length && entry.dp == null

export function getSellValue(item) {
  return Math.max(1, Math.floor((item.cost || UNKNOWN_COST) * SELL_RATE))
}

export function buyItemFromMerchant(entity, item) {
  const money = moneyOf(entity)
  const cost = item.cost || 0
  if (money < cost) return refuse(`Dinheiro insuficiente: ${item.name} custa ${cost} ₾, e você tem ${money} ₾.`)
  const bag = bagOf(entity)
  const index = bag.findIndex(isSamePlainItem(item))
  const inventory = index === -1 ? [...bag, { ...item }] : bag.with(index, { ...bag[index], quantity: amountOf(bag[index]) + 1 })
  return { success: true, changes: withMoney(money - cost, inventory), message: `comprou **${item.name}** por ${cost} ₾.` }
}

export function sellItemToMerchant(entity, index) {
  const bag = bagOf(entity)
  const item = bag[index]
  if (!item) return refuse('Esse item não está mais na sua mochila.')
  const value = getSellValue(item)
  const inventory = amountOf(item) > 1 ? bag.with(index, { ...item, quantity: amountOf(item) - 1 }) : bag.toSpliced(index, 1)
  return { success: true, changes: withMoney(moneyOf(entity) + value, inventory), message: `vendeu **${item.name}** por ${value} ₾.` }
}
