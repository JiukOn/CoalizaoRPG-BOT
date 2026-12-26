import { describe, expect, it } from 'vitest'
import type { BagItem } from './equipment.ts'
import { buildShops, buyItem, sellItem } from './merchant.ts'

type Customer = Parameters<typeof buyItem>[0]

const knife: BagItem = { id: 'knife', name: 'Faca', cost: 45 }

const done = (trade: ReturnType<typeof buyItem>) => {
  if ('refusal' in trade) throw new Error(trade.refusal)
  return trade.changes
}
const buy = (customer: Customer) => done(buyItem(customer, knife))
const sell = (customer: Customer) => done(sellItem(customer, 0))

describe('mercador', () => {
  it('vende só itens comuns e com preço', () => {
    const name = (text: string) => ({ 'pt-br': text })
    const shops = buildShops([
      { id: 'a', name: name('Adaga de Ferro'), category: 'weapons', price: 12, damage: '1d4 - 1', rarity: 'comum' },
      { id: 'b', name: name('Pedra'), category: 'weapons', price: 0, rarity: 'comum' },
      { id: 'c', name: name('Kusanagi'), category: 'weapons', price: 90, rarity: 'mito' },
    ])
    expect(shops.find(({ id }) => id === 'weaponsmith')?.items).toMatchObject([{ id: 'a', type: 'weapon', cost: 12, damage: '1d4 - 1' }])
  })

  it('cobra o preço e junta itens iguais', () => {
    const once = buy({ credits: 150, inventory: [] } as Customer)
    expect(once).toMatchObject({ credits: 105, money: 105, inventory: [{ name: 'Faca' }] })
    expect(buy(once)).toMatchObject({ money: 60, inventory: [{ id: 'knife', quantity: 2 }] })
  })

  it('recusa a compra sem dinheiro', () => {
    expect(buyItem({ credits: 20, inventory: [] } as Customer, knife)).toEqual({ refusal: expect.stringContaining('Dinheiro insuficiente') })
  })

  it('vende uma unidade por vez, pela metade do preço', () => {
    const once = sell({ credits: 50, inventory: [{ ...knife, quantity: 2 }] } as Customer)
    expect(once).toMatchObject({ money: 72, inventory: [{ quantity: 1 }] })
    expect(sell(once)).toMatchObject({ money: 94, inventory: [] })
    expect(sellItem({ inventory: [] }, 0)).toHaveProperty('refusal')
  })
})
