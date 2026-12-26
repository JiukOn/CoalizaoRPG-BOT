import { describe, expect, it } from 'vitest'
import { generateLoot } from './loot.ts'

const catalog = [
  { id: 'pedra', name: { 'pt-br': 'Pedra' }, category: 'projectiles', rarity: 'comum' },
  { id: 'colar', name: { 'pt-br': 'Colar do Abismo' }, category: 'vestments', rarity: 'mito' },
]

describe('espólio', () => {
  it('cresce com os inimigos e o perigo, e nunca traz item raro', () => {
    const lowest = () => 0
    expect(generateLoot(1, 'trivial', catalog, lowest)).toMatchObject({ money: 10, cells: 1 })
    const loot = generateLoot(3, 'deadly', catalog, lowest)
    expect(loot).toMatchObject({ money: 120, cells: 6 })
    expect(loot.items.map(({ name }) => name)).toEqual(['Pedra'])
  })
})
