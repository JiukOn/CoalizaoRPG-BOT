import { afterEach, describe, expect, it, vi } from 'vitest'
import { BASE_ITEMS } from '@data/items/index.ts'
import { consumeItem, getConsumables } from './consumables.ts'
import type { Entity } from './entity.ts'
import type { BagItem } from './equipment.ts'

const hero: Entity & { inventory: BagItem[] } = {
  entityType: 'hero', hp: 5, attributes: { vit: 10 },
  inventory: [
    { id: 'cha_de_bati', name: 'Chá de Bati', type: 'consumable', quantity: 2 },
    { id: 'xyz', name: 'cha de bati', type: 'consumable', quantity: 1 },
    { id: 'xarope', name: 'Xarope', type: 'consumable', quantity: 1 },
    { id: 'war_bow', name: 'Arco de Guerra', type: 'weapon', quantity: 1 },
  ],
}
const roll = (d20: number, d4 = 1) => {
  vi.spyOn(Math, 'random').mockReturnValueOnce((d20 - 0.5) / 20).mockReturnValueOnce((d4 - 0.5) / 4)
}
const consume = (entity: Entity, id: string) => {
  const result = consumeItem(entity, id, BASE_ITEMS)
  if (!result || 'refusal' in result) throw new Error(`${id} não foi usado`)
  return { message: result.message, changes: result.changes, bag: result.changes.inventory as BagItem[] }
}

describe('consumables', () => {
  afterEach(() => vi.restoreAllMocks())

  it('lists only consumables of the inventory', () => {
    expect(getConsumables(hero.inventory).map(item => item.id)).toEqual(['cha_de_bati', 'xyz', 'xarope'])
    expect(consumeItem(hero, 'war_bow', BASE_ITEMS)).toBeNull()
  })

  it('heals 1d4 - 1 when the test passes 10 and spends one unit', () => {
    roll(11, 4)
    const { changes, bag } = consume(hero, 'cha_de_bati')
    expect(changes.hp).toBe(8)
    expect(bag[0]?.quantity).toBe(1)
  })

  it('spends the item without healing on a failed test', () => {
    roll(10)
    const { changes, bag } = consume(hero, 'xyz')
    expect(changes).not.toHaveProperty('hp')
    expect(bag.map(item => item.id)).not.toContain('xyz')
  })

  it('never heals above the maximum life', () => {
    roll(20, 4)
    expect(consume({ ...hero, hp: 9 }, 'cha_de_bati').changes.hp).toBe(10)
  })

  it('leaves the other effects to the Mestre', () => {
    const { changes, message } = consume(hero, 'xarope')
    expect(changes).not.toHaveProperty('hp')
    expect(message).toContain('O Mestre aplica o efeito')
  })
})
