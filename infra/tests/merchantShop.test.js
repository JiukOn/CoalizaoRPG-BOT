import { describe, it, expect } from 'vitest'
import {
  buyItemFromMerchant,
  sellItemToMerchant,
  buildMerchantCatalogs,
} from '../../shared/utils/merchantShop.js'

describe('Merchant Shop & Economy System', () => {
  it('sells only priced and common items of the catalog', () => {
    const name = text => ({ 'pt-br': text })
    const catalogs = buildMerchantCatalogs([
      { id: 'a', name: name('Adaga de Ferro'), category: 'weapons', price: 12, damage: '1d4 - 1', rarity: 'comum' },
      { id: 'b', name: name('Pedra'), category: 'weapons', price: 0, rarity: 'comum' },
      { id: 'c', name: name('Kusanagi'), category: 'weapons', price: 90, rarity: 'mito' },
    ])
    expect(catalogs.weaponsmith.items).toMatchObject([{ id: 'a', type: 'weapon', cost: 12, damage: '1d4 - 1' }])
  })

  const knife = { id: 'knife', name: 'Faca', cost: 45 }

  it('buys an item and stacks equal ones', () => {
    const { changes } = buyItemFromMerchant({ credits: 150, inventory: [] }, knife)
    expect(changes).toMatchObject({ credits: 105, money: 105, inventory: [{ name: 'Faca' }] })
    expect(buyItemFromMerchant(changes, knife).changes).toMatchObject({ money: 60, inventory: [{ id: 'knife', quantity: 2 }] })
  })

  it('refuses a purchase without enough money', () => {
    const { success, message, changes } = buyItemFromMerchant({ credits: 20, inventory: [] }, knife)
    expect(success).toBe(false)
    expect(message).toContain('Dinheiro insuficiente')
    expect(changes).toEqual({})
  })

  it('sells one unit at a time for half the price', () => {
    const { changes } = sellItemToMerchant({ credits: 50, inventory: [{ ...knife, quantity: 2 }] }, 0)
    expect(changes).toMatchObject({ money: 72, inventory: [{ quantity: 1 }] })
    expect(sellItemToMerchant(changes, 0).changes).toMatchObject({ money: 94, inventory: [] })
    expect(sellItemToMerchant({ inventory: [] }, 0).success).toBe(false)
  })
})
