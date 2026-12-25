import { afterEach, describe, expect, it, vi } from 'vitest'
import * as diceRoller from '../../shared/utils/diceRoller.js'
import { BASE_ITEMS } from '../../database/infodata/items/index.js'
import { consumeItem, getConsumables } from '../../shared/utils/consumables.js'

const hero = {
  entityType: 'hero', hp: 5, attributes: { vit: 10 },
  inventory: [
    { id: 'cha_de_bati', name: 'Chá de Bati', type: 'consumable', quantity: 2 },
    { id: 'xyz', name: 'cha de bati', type: 'consumable', quantity: 1 },
    { id: 'xarope', name: 'Xarope', type: 'consumable', quantity: 1 },
    { id: 'war_bow', name: 'Arco de Guerra', type: 'weapon', quantity: 1 },
  ],
}
const roll = (...values) => {
  const spy = vi.spyOn(diceRoller, 'rollDice')
  values.forEach(value => spy.mockReturnValueOnce([value]))
}

describe('consumables', () => {
  afterEach(() => vi.restoreAllMocks())

  it('lists only consumables of the inventory', () => {
    expect(getConsumables(hero.inventory).map(item => item.id)).toEqual(['cha_de_bati', 'xyz', 'xarope'])
    expect(consumeItem(hero, 'war_bow', BASE_ITEMS)).toBeNull()
  })

  it('heals 1d4 - 1 when the test passes 10 and spends one unit', () => {
    roll(11, 4)
    const { changes } = consumeItem(hero, 'cha_de_bati', BASE_ITEMS)
    expect(changes.hp).toBe(8)
    expect(changes.inventory[0].quantity).toBe(1)
  })

  it('spends the item without healing on a failed test', () => {
    roll(10)
    const { changes } = consumeItem(hero, 'xyz', BASE_ITEMS)
    expect(changes).not.toHaveProperty('hp')
    expect(changes.inventory.map(item => item.id)).not.toContain('xyz')
  })

  it('never heals above the maximum life', () => {
    roll(20, 4)
    expect(consumeItem({ ...hero, hp: 9 }, 'cha_de_bati', BASE_ITEMS).changes.hp).toBe(10)
  })

  it('leaves the other effects to the Mestre', () => {
    const { changes, message } = consumeItem(hero, 'xarope', BASE_ITEMS)
    expect(changes).not.toHaveProperty('hp')
    expect(message).toContain('O Mestre aplica o efeito')
  })
})
