import { describe, expect, it } from 'vitest'
import { BASE_ITEMS } from '@data/items/index.js'
import { changeEquipment, findEquippedWeapon, findItemSlot, normalizeEquipment } from '../../shared/utils/equipment.js'
import { getWeaponDamage } from '../../shared/utils/combatUtils.js'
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
