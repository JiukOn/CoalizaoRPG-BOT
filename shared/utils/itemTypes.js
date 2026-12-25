import { getEntityName } from './entityFormatting.js'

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
}

export function getItemGroup(item) {
  const type = typeof item?.type === 'string' ? item.type : item?.type?.['pt-br'] || ''
  const key = type.split(' - ')[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
  return GROUP_BY_TYPE[key] || 'diverso'
}

const INVENTORY_TYPE_BY_CATEGORY = { weapons: 'weapon', shields: 'shield', consumables: 'consumable' }

export function getInventoryType(item) {
  return INVENTORY_TYPE_BY_CATEGORY[item?.category] || 'misc'
}

export function toInventoryItem(item) {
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

export function isCommonLoot(item) {
  return !['mito', 'sentimental'].includes(item?.rarity)
}
