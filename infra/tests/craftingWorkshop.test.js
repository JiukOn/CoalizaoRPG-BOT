import { afterEach, describe, it, expect, vi } from 'vitest'
import * as diceRoller from '../../shared/utils/diceRoller.js'
import { BASE_MODIFICATIONS } from '../../database/infodata/modifications/index.js'
import { resolveAttack } from '../../shared/utils/combatUtils.js'
import {
  applyWeaponModification,
  getWeaponModificationOptions,
  removeWeaponModification,
} from '../../shared/utils/craftingWorkshop.js'

const find = id => BASE_MODIFICATIONS.find(mod => mod.id === id)

describe('Oficina de armas', () => {
  afterEach(() => vi.restoreAllMocks())

  it('offers only weapon modifications that are not penalties', () => {
    const ids = getWeaponModificationOptions(BASE_MODIFICATIONS).map(mod => mod.id)
    expect(ids).toEqual(expect.arrayContaining(['sharpened', 'heated', 'lightweight']))
    expect(ids).not.toContain('fragile')
    expect(ids).not.toContain('armored')
  })

  it('keeps a single modification per weapon', () => {
    const bow = { name: 'Arco', modifications: ['perceptive'] }
    const changed = applyWeaponModification(bow, find('lightweight'))
    expect(changed.updatedWeapon.modifications).toEqual(['lightweight'])
    expect(applyWeaponModification(changed.updatedWeapon, find('lightweight')).success).toBe(false)
    expect(applyWeaponModification(bow, find('armored')).success).toBe(false)
    expect(removeWeaponModification(changed.updatedWeapon).updatedWeapon.modifications).toEqual([])
    expect(removeWeaponModification({ name: 'Arco' }).success).toBe(false)
  })

  it('applies attack and damage bonuses in combat', () => {
    const attack = (modifications, attackType = 'melee') => {
      vi.spyOn(diceRoller, 'rollDice').mockReturnValueOnce([10]).mockReturnValueOnce([3])
      return resolveAttack({ attacker: { equipment: { "Right Hand": { damage: '1d4', modifications } } }, defender: {}, attackType })
    }
    expect(attack([])).toMatchObject({ attackTotal: 10, damage: 3 })
    expect(attack(['sharpened'])).toMatchObject({ attackTotal: 10, damage: 4 })
    expect(attack(['heavyweight'])).toMatchObject({ attackTotal: 11, damage: 3 })
    expect(attack(['lightweight'])).toMatchObject({ attackTotal: 10 })
    expect(attack(['lightweight'], 'ranged')).toMatchObject({ attackTotal: 11 })
  })
})
