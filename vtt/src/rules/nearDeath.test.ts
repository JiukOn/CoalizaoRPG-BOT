import { afterEach, describe, expect, it, vi } from 'vitest'
import * as diceRoller from './dice.ts'
import {
  clearNearDeathOnHeal, getNearDeath, passNearDeathTurn, rollNearDeathResistance, setNearDeathCare,
} from './nearDeath.ts'
import { filterMovement } from '../server/gameState.ts'
import { resolvePlayerAttack } from '../server/playerCombat.ts'
import type { Entity } from './entity.ts'

const fallen: Entity & { id: string } = { id: 'h', entityType: 'hero', hp: 0, attributes: { vit: 10, res: 10 } }
const after = (hero: Entity, turns: number) => {
  let current = hero
  for (let i = 0; i < turns; i += 1) current = { ...current, nearDeath: passNearDeathTurn(current) }
  return current
}

describe('Quase Morte', () => {
  afterEach(() => vi.restoreAllMocks())

  it('only applies to heroes without life', () => {
    expect(getNearDeath({ ...fallen, hp: 1 })).toBeNull()
    expect(getNearDeath({ entityType: 'creature', hp: 0 })).toBeNull()
  })

  it('reaches the limit on turn 2 without care and on turn 3 with care', () => {
    expect(getNearDeath(after(fallen, 1))!.atLimit).toBe(false)
    expect(getNearDeath(after(fallen, 2))!.atLimit).toBe(true)
    const cared = { ...fallen, nearDeath: setNearDeathCare(fallen, true) }
    expect(getNearDeath(after(cared, 2))!.atLimit).toBe(false)
    expect(getNearDeath(after(cared, 3))!.atLimit).toBe(true)
  })

  it('adds one turn for a 20 in the RES test and another for care', () => {
    const spy = vi.spyOn(diceRoller, 'rollDice')
    spy.mockReturnValueOnce([19])
    expect(rollNearDeathResistance(fallen)!.resisted).toBe(false)
    spy.mockReturnValueOnce([20])
    const resisted = { ...fallen, nearDeath: rollNearDeathResistance(fallen)!.nearDeath }
    expect(getNearDeath(after(resisted, 2))!.atLimit).toBe(false)
    expect(getNearDeath(after(resisted, 3))).toMatchObject({ limit: 3, atLimit: true, canExtend: true })
    const both = { ...resisted, nearDeath: setNearDeathCare(resisted, true) }
    expect(getNearDeath(after(both, 3))!.atLimit).toBe(false)
    expect(getNearDeath(after(both, 9))).toMatchObject({ turns: 4, limit: 4, atLimit: true, canExtend: false })
  })

  it('ends when the hero recovers life', () => {
    expect(clearNearDeathOnHeal({ hp: 3 })).toEqual({ hp: 3, nearDeath: null })
    expect(clearNearDeathOnHeal({ hp: 0 })).toEqual({ hp: 0 })
  })

  it('blocks attacks and movement while unconscious', () => {
    const gameState = { entityMap: { h: { ...fallen }, m: { id: 'm', entityType: 'creature', vit: 4 } } }
    expect(resolvePlayerAttack({ gameState, characterId: 'h', playerName: 'H' }, { targetId: 'm', attackType: 'melee' })).toBeNull()
    expect(filterMovement({ mapX: 1, mapY: 2, inventory: [] }, { ...fallen })).toEqual({})
  })
})
