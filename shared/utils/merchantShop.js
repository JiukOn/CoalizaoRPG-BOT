/* merchantShop.js — NPC merchant shops, catalog presets, buy/sell transactions */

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

/**
 * Purchases an item from merchant and transfers to player entity
 * @param {object} playerEntity
 * @param {object} item
 * @returns {{ updatedPlayer: object, success: boolean, message: string }}
 */
export function buyItemFromMerchant(playerEntity, item) {
  if (!playerEntity || !item) {
    return { updatedPlayer: playerEntity, success: false, message: 'Dados de compra inválidos.' }
  }

  const currentMoney = playerEntity.money ?? playerEntity.credits ?? 0
  const cost = item.cost || 0

  if (currentMoney < cost) {
    return {
      updatedPlayer: playerEntity,
      success: false,
      message: `Dinheiro insuficiente! Você precisa de ${cost} ₾ (Possui ${currentMoney} ₾).`,
    }
  }

  const updatedMoney = currentMoney - cost
  const currentInventory = Array.isArray(playerEntity.inventory) ? [...playerEntity.inventory] : []
  currentInventory.push({ ...item })

  const updatedPlayer = {
    ...playerEntity,
    money: updatedMoney,
    credits: updatedMoney,
    inventory: currentInventory,
  }

  return {
    updatedPlayer,
    success: true,
    message: `🛒 Compra realizada: **${item.name}** por ${cost} ₾!`,
  }
}

/**
 * Sells an item from player inventory back to merchant for credits
 * @param {object} playerEntity
 * @param {number} itemIndex
 * @param {number} sellRate Default 50% (0.5)
 * @returns {{ updatedPlayer: object, success: boolean, earnedCredits: number, message: string }}
 */
export function sellItemToMerchant(playerEntity, itemIndex, sellRate = 0.5) {
  if (!playerEntity || !Array.isArray(playerEntity.inventory)) {
    return { updatedPlayer: playerEntity, success: false, earnedCredits: 0, message: 'Inventário inválido.' }
  }

  const inventory = [...playerEntity.inventory]
  if (itemIndex < 0 || itemIndex >= inventory.length) {
    return { updatedPlayer: playerEntity, success: false, earnedCredits: 0, message: 'Item não encontrado.' }
  }

  const [soldItem] = inventory.splice(itemIndex, 1)
  const baseCost = soldItem.cost || 20
  const earnedCredits = Math.max(1, Math.floor(baseCost * sellRate))

  const currentMoney = playerEntity.money ?? playerEntity.credits ?? 0
  const updatedMoney = currentMoney + earnedCredits

  const updatedPlayer = {
    ...playerEntity,
    money: updatedMoney,
    credits: updatedMoney,
    inventory,
  }

  return {
    updatedPlayer,
    success: true,
    earnedCredits,
    message: `💰 Venda concluída: **${soldItem.name}** vendido por +${earnedCredits} ₾!`,
  }
}
