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

  it('allows buying an item when player has enough credits', () => {
    const player = { name: 'Aurelio', credits: 150, inventory: [] }
    const knife = { id: 'knife', name: 'Faca', cost: 45 }

    const res = buyItemFromMerchant(player, knife)

    expect(res.success).toBe(true)
    expect(res.updatedPlayer.credits).toBe(105)
    expect(res.updatedPlayer.inventory.length).toBe(1)
    expect(res.updatedPlayer.inventory[0].name).toBe('Faca')
  })

  it('rejects purchase when player lacks credits', () => {
    const poorPlayer = { name: 'Aurelio', credits: 20, inventory: [] }
    const rifle = { id: 'rifle', name: 'Rifle', cost: 280 }

    const res = buyItemFromMerchant(poorPlayer, rifle)

    expect(res.success).toBe(false)
    expect(res.message).toContain('Dinheiro insuficiente')
    expect(poorPlayer.credits).toBe(20)
  })

  it('sells item from inventory for 50% value', () => {
    const player = {
      name: 'Aurelio',
      credits: 50,
      inventory: [{ id: 'knife', name: 'Faca', cost: 60 }],
    }

    const res = sellItemToMerchant(player, 0, 0.5)

    expect(res.success).toBe(true)
    expect(res.earnedCredits).toBe(30)
    expect(res.updatedPlayer.credits).toBe(80)
    expect(res.updatedPlayer.inventory.length).toBe(0)
  })
})
