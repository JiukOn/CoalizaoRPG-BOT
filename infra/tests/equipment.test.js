import { describe, expect, it } from 'vitest'
import { BASE_ITEMS } from '@data/items/index.js'
import { changeEquipment, changeOutfit, swapEquipment, findEquippedWeapon, findItemSlot, normalizeEquipment } from '@rules/equipment.ts'
import { getWeaponDamage } from '@rules/combat.ts'
import { filterPlayerChanges } from '../../shared/utils/sessionRules.js'

const itemsById = new Map([
  ['club', { id: 'club', name: { 'pt-br': 'Porrete' }, type: 'Arma', damage: '1d4 + 1' }],
  ['hat', { id: 'hat', name: { 'pt-br': 'Chapéu' }, type: 'Vestimenta - Cabeça' }],
])

describe('equipamento', () => {
  it('converte os nomes antigos de espaço para um só vocabulário', () => {
    expect(normalizeEquipment({ cabeca: { name: 'Elmo' }, 'Right Hand': 'club', pes: null, Neck: '' }))
      .toEqual({ Head: { name: 'Elmo' }, 'Right Hand': 'club' })
  })

  it('mantém a arma que o jogador equipou por último nas mesas antigas', () => {
    const { slot, weapon } = findEquippedWeapon({ mainHand: { name: 'Lança', damage: '1d4 + 3' }, 'Right Hand': 'club' }, itemsById)
    expect([slot, weapon.name]).toEqual(['Right Hand', 'Lança'])
  })

  it('usa o dano da arma equipada e volta ao desarmado quando ela sai', () => {
    const armed = changeEquipment({}, 'Right Hand', 'club', itemsById)
    expect(getWeaponDamage(armed)).toBe('1d4 + 1')
    expect(getWeaponDamage(changeEquipment(armed.equipment, 'Right Hand', null, itemsById))).toBe('')
  })

  it('troca o item, os atributos e a mochila juntos', () => {
    const catalog = new Map([
      ['ring', { id: 'ring', name: 'Anel', type: 'Vestimenta - Mãos / Acessório das Mãos', stats: { enr: 3 } }],
      ['glove', { id: 'glove', name: 'Luva', type: 'Vestimenta - Mãos / Acessório das Mãos', stats: { vit: 1 } }],
    ])
    const glove = { id: 'glove', name: 'Luva', quantity: 2 }
    const hero = {
      classId: 'monk', attributes: { vit: 5, enr: 5 }, tempModifiers: { enr: 3 }, hp: 5, enr: 8,
      equipment: { 'Hand Accessories': 'ring' }, inventory: [glove],
    }
    const changes = swapEquipment(hero, 'Hand Accessories', glove, catalog)
    expect(changes).toMatchObject({ maxHp: 6, hp: 5, maxEnr: 5, enr: 5, tempModifiers: { vit: 1, enr: 0 } })
    expect(changes.inventory).toMatchObject([{ id: 'glove', quantity: 1 }, { id: 'ring', quantity: 1 }])
    const undressed = swapEquipment({ ...hero, ...changes }, 'Hand Accessories', null, catalog)
    expect(undressed.tempModifiers).toMatchObject({ vit: 0, enr: 0 })
    expect(undressed.inventory).toMatchObject([{ id: 'glove', quantity: 2 }, { id: 'ring' }])
  })

  it('aplica só as trocas feitas no formulário do Mestre', () => {
    const catalog = new Map([
      ['ring', { id: 'ring', name: 'Anel', type: 'Vestimenta - Mãos / Acessório das Mãos', stats: { enr: 3 } }],
      ['boots', { id: 'boots', name: 'Botas', type: 'Vestimenta - Pé', stats: { dex: 2 } }],
      ['cap', { id: 'cap', name: 'Gorro', type: 'Vestimenta - Cabeça', stats: { int: 1 } }],
    ])
    const hero = {
      classId: 'monk', attributes: { vit: 5, enr: 5 }, tempModifiers: { enr: 3, int: 1 },
      equipment: { 'Hand Accessories': 'ring', Head: 'cap' }, inventory: [],
    }
    const changed = changeOutfit(hero, { Head: 'cap', Feet: 'boots' }, catalog)
    expect(changed.tempModifiers).toMatchObject({ enr: 0, int: 1, dex: 2 })
    expect(changed.equipment).toMatchObject({ Head: 'cap', Feet: { id: 'boots' } })
    expect(changed.inventory).toMatchObject([{ id: 'ring' }])
    expect(changed.hp).toBeUndefined()
    expect(changeOutfit(hero, hero.equipment, catalog)).toBe(hero)
  })

  it('encontra o espaço pelo tipo do item', () => {
    expect(findItemSlot({ id: 'hat', type: 'misc' }, itemsById)).toBe('Head')
    expect(findItemSlot({ id: 'x', type: 'shield' }, itemsById)).toBe('Left Hand')
    expect(findItemSlot({ id: 'x', type: 'misc' }, itemsById)).toBeNull()
  })

  it('tem espaço para todas as vestimentas do acervo', () => {
    const clothes = BASE_ITEMS.filter(item => String(item.type).startsWith('Vestimenta'))
    expect(clothes.filter(item => !findItemSlot(item)).map(item => item.type)).toEqual([])
  })

  it('deixa o jogador gastar pontos especiais, mas não ganhar', () => {
    expect(filterPlayerChanges({ stylePoint: true, creativityPoint: false }, {})).toEqual({ creativityPoint: false })
  })
})
