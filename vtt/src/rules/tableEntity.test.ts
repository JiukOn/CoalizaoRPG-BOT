import { describe, it, expect } from 'vitest'
import { toInventoryList } from './items.ts'
import { toTableEntity } from './tableEntity.ts'

const items = new Map([['hatchet', { id: 'hatchet', name: { 'pt-br': 'Machadinha' }, category: 'weapons', weight: 2 }]])

describe('tableEntity', () => {
  it('turns numbered slots into a list with real items', () => {
    const list = toInventoryList({ 1: 'hatchet', 2: 'hatchet', 3: '', 4: 'bone_helmet' }, items)
    expect(list).toEqual([
      { id: 'hatchet', name: 'Machadinha', weight: 2, quantity: 2, type: 'weapon' },
      { id: 'bone_helmet', name: 'Bone helmet', weight: 0, quantity: 1, type: 'misc' },
    ])
    expect(toInventoryList(list)).toBe(list)
    expect(toInventoryList(null)).toEqual([])
  })

  it('normalizes hero names and leaves npc inventories alone', () => {
    const hero = toTableEntity({ id: 'a', name: { 'pt-br': 'Ana' }, classId: 'monk', inventory: { 1: 'hatchet' } }, items)
    expect(hero.name).toBe('Ana')
    expect(hero.inventory).toHaveLength(1)
    const npc = toTableEntity({ id: 'b', name: 'Rui', entityType: 'npc', inventory: { 1: 'hatchet' } }, items)
    expect(npc.inventory).toEqual({ 1: 'hatchet' })
  })
})
