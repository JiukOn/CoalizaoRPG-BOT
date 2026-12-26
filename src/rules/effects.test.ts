import { afterEach, describe, expect, it, vi } from 'vitest'
import { BASE_ITEMS } from '@data/items/index.ts'
import { ALL_EFFECTS } from '@data/effects/index.ts'
import { getFinalAttribute } from './attributes.ts'
import { resolveAttack } from './combat.ts'
import { getWornItems, wearAttackerWeapon, wearDefenderGear } from './durability.ts'
import { canAct, canMove, rollMovementDie, rollTest, triggerMomentTest } from './effects.ts'
import { calmMind, endTurn, startTurn } from './effectTurns.ts'
import type { Entity } from './entity.ts'
import { swapEquipment } from './equipment.ts'
import type { Item, Wearer } from './equipment.ts'
import { isUnconscious } from './nearDeath.ts'
import { getRepairAbilities, repairItem } from './repair.ts'
import { passStealthTurn, rollPerception, rollStealth, type StealthLevel } from './stealth.ts'
import { filterMovement } from '../server/gameState.ts'
import { resolvePlayerAttack } from '../server/playerCombat.ts'
import { visibleKeysFor } from '../server/playerView.ts'

const ITEMS = new Map((BASE_ITEMS as (Item & { id: string })[]).map(item => [item.id, item]))

function dice(...rolls: [number, number][]) {
  const spy = vi.spyOn(Math, 'random')
  rolls.forEach(([value, faces]) => spy.mockReturnValueOnce((value - 0.5) / faces))
  return spy
}

const catalog = (id: string) => (ALL_EFFECTS as { id: string; category: string }[]).find(effect => effect.id === id)!
const hero = (extra: Entity = {}): Entity => ({
  id: 'h', entityType: 'hero', hp: 10,
  attributes: { vit: 10, dex: 10, crm: 10, frc: 10, int: 10, res: 10, pre: 10, enr: 10 },
  ...extra,
})
const withEffects = (...ids: string[]) => hero({ effects: ids.map(id => ({ ...catalog(id), turnsRemaining: null })) })

afterEach(() => vi.restoreAllMocks())

describe('efeitos no início do turno', () => {
  it('Sangramento tira 1 de vida por turno', () => {
    expect(startTurn(withEffects('bleeding')).changes.hp).toBe(9)
  })

  it('Queimadura tira 1 de vida por turno', () => {
    expect(startTurn(withEffects('burning')).changes.hp).toBe(9)
  })

  it('Congelamento fica com o pior dado de movimento', () => {
    dice([4, 4], [2, 4])
    expect(rollMovementDie(withEffects('freezing')).roll).toBe(2)
  })

  it.each([[2, false], [3, true]])('Curto com 1d4 = %i deixa agir: %s', (roll, free) => {
    dice([roll, 4])
    const { changes } = startTurn(withEffects('short_circuit'))
    expect([canAct(changes), canMove(changes)]).toEqual([free, free])
  })

  it('Florada nunca zera a vida e trava quem fica com 1', () => {
    dice([4, 4])
    const { changes } = startTurn({ ...withEffects('florescence'), hp: 3 })
    expect(changes.hp).toBe(1)
    expect(canAct(changes)).toBe(false)
  })

  it.each([[11, true], [12, false]])('Medo com 1d20 = %i deixa agir: %s', (roll, acts) => {
    dice([roll, 20])
    expect(canAct(startTurn(withEffects('fear')).changes)).toBe(acts)
  })

  it('Sangralisia só trava o movimento, e só com Sangramento', () => {
    dice([1, 4])
    const { changes } = startTurn(withEffects('bleeding', 'sangralisia'))
    expect([canAct(changes), canMove(changes)]).toEqual([true, false])
    expect(startTurn(withEffects('sangralisia')).changes.turnBlock).toBeNull()
  })

  it('Afogamento só testa desmaio a partir do 3º turno, por 2 turnos', () => {
    let entity = withEffects('drowning')
    dice([1, 4])
    for (const expected of [true, true, false]) {
      entity = { ...entity, ...startTurn(entity).changes }
      expect(canAct(entity)).toBe(expected)
    }
    entity = { ...entity, effects: entity.effects!.filter(effect => effect.id !== 'drowning') }
    entity = { ...entity, ...endTurn(entity).changes }
    expect(canAct(entity)).toBe(false)
    entity = { ...entity, ...endTurn(entity).changes }
    expect(canAct(entity)).toBe(true)
  })

  it('Morto-Vivo segura a vida zerada por 2 turnos e depois vem a Quase Morte', () => {
    let entity: Entity = { ...withEffects('black_blood'), hp: 0 }
    const states = [1, 2, 3].map(() => {
      entity = { ...entity, ...startTurn(entity).changes }
      return isUnconscious(entity)
    })
    expect(states).toEqual([false, false, true])
  })

  it('testa a inativação só a partir do 2º turno, com 1d20 + RES > 1d20 + 5', () => {
    const first = { ...withEffects('anxiety'), ...startTurn(withEffects('anxiety')).changes }
    expect(first.effects).toHaveLength(1)
    dice([14, 20], [11, 20])
    expect(startTurn(first).changes.effects).toHaveLength(1)
    dice([15, 20], [11, 20])
    expect(startTurn(first).changes.effects).toHaveLength(0)
  })

  it('o bloqueio do turno acaba com o turno', () => {
    expect(endTurn(hero({ turnBlock: { action: true, movement: true, reason: 'Medo' } })).changes.turnBlock).toBeNull()
  })
})

describe('efeitos nos atributos e nos testes', () => {
  it('Ansiedade e Depressivo reduzem o CRM', () => {
    expect(getFinalAttribute(withEffects('anxiety', 'depression'), 'crm')).toBe(7)
  })

  it('Arritmia só pesa depois do teste de alto esforço', () => {
    const entity = withEffects('arrhythmia')
    expect(getFinalAttribute(entity, 'dex')).toBe(10)
    dice([2, 4])
    expect(getFinalAttribute({ ...entity, ...triggerMomentTest(entity, 'arrhythmia') }, 'dex')).toBe(9)
  })

  it('Confusão rola com prejuízo e fere com 7 ou menos', () => {
    dice([18, 20], [7, 20], [3, 4])
    expect(rollTest(withEffects('confusion'), { attribute: 'int' })).toMatchObject({ roll: 7, selfDamage: 3 })
  })

  it('Azar nunca acerta o crítico', () => {
    dice([20, 20])
    expect(rollTest(withEffects('bad_luck'), { attribute: 'frc' }).roll).toBe(19)
  })

  it('Fraqueza tira 2 do ataque e 1d4 do dano', () => {
    dice([15, 20], [4, 4], [2, 4])
    const attack = resolveAttack({ attacker: withEffects('weakness'), defender: { frc: 0 } })
    expect(attack).toMatchObject({ attackBonus: 0, damage: 3 })
  })

  it('Lentidão e Náusea pesam no movimento, sem passar de 1', () => {
    dice([4, 4], [1, 4])
    expect(rollMovementDie(withEffects('slowness', 'nausea')).roll).toBe(1)
  })
})

describe('efeitos no servidor e no descanso', () => {
  const gameState = (attacker: Entity) => ({ entityMap: { h: { ...attacker }, c: { id: 'c', tableId: 'c', entityType: 'creature', name: 'Lobo', frc: 0 } } })
  const request = (attacker: Entity) => resolvePlayerAttack({ gameState: gameState(attacker), characterId: 'h', playerName: 'A' }, { targetId: 'c', attackType: 'melee' })

  it('quem está travado não ataca nem se move', () => {
    expect(request(withEffects('locked'))).toBeNull()
    expect(request(hero())).not.toBeNull()
    expect(filterMovement({ mapX: 1, notes: 1 }, { ...withEffects('locked') })).toEqual({})
  })

  it('o descanso bom pede teste e o crítico não', () => {
    dice([1, 20], [20, 20])
    expect(calmMind(withEffects('fear'), 'good').changes).toEqual({})
    expect(calmMind(withEffects('fear'), 'critical').changes.effects).toEqual([])
  })
})

describe('furtividade', () => {
  it.each([[1, undefined], [5, undefined], [6, 'partial'], [9, 'partial'], [10, 'hidden']])('1d20 = %i resulta em %s', (roll, level) => {
    dice([roll, 20])
    expect(rollStealth(hero(), 'environment').stealth.level).toBe(level)
  })

  it.each([['environment', 'pre'], ['social', 'int'], ['intrusion', 'dex']] as const)('%s é contestada por %s, e o empate revela', (mode, attribute) => {
    const target = hero({ stealth: { active: true, mode, score: 12, level: 'partial' } })
    dice([10, 20], [9, 20])
    expect(rollPerception(hero(), target)).toMatchObject({ attribute, noticed: true })
    expect(rollPerception(hero(), target).noticed).toBe(false)
  })

  it('pede novo teste a cada 2 turnos', () => {
    const once = passStealthTurn(hero({ stealth: { active: true } }))!
    expect(once.needsRetest).toBe(false)
    expect(passStealthTurn(hero({ stealth: once }))!.needsRetest).toBe(true)
  })

  it('esconde dos jogadores a criatura oculta, mas não a parcial', () => {
    const state = (level: StealthLevel) => ({ entityMap: { c: { id: 'c', entityType: 'creature', stealth: { active: true, level } } } })
    expect(visibleKeysFor(state('hidden'), null, 'h').size).toBe(0)
    expect(visibleKeysFor(state('partial'), null, 'h').size).toBe(1)
  })
})

describe('durabilidade', () => {
  const weapon = [...ITEMS.values()].find(item => item.type === 'Arma' && item.damage && Number(item.dpMax) > 4)!
  const armor = [...ITEMS.values()].find(item => item.type === 'Vestimenta - Corpo' && Number(item.dpMax) > 4)!
  const armed = hero({ equipment: { 'Right Hand': weapon.id, Chest: armor.id }, inventory: [{ id: weapon.id }] })
  const attack = (attackRoll: number) => ({ attackType: 'melee', attackRoll, hit: attackRoll === 20 }) as const

  it('só o Desastre gasta a arma, e o desgaste vai junto para a mochila', () => {
    expect(wearAttackerWeapon(armed, attack(2), ITEMS)).toBeNull()
    dice([3, 4])
    const { changes } = wearAttackerWeapon(armed, attack(1), ITEMS)!
    const dp = Number(weapon.dpMax) - 3
    expect(getWornItems({ ...armed, ...changes }, ITEMS)[1]).toMatchObject({ dp })
    const bag = swapEquipment({ ...armed, ...changes } as Wearer, 'Right Hand', null, ITEMS).inventory
    expect(bag).toMatchObject([{ id: weapon.id }, { id: weapon.id, dp }])
  })

  it('só o Crítico gasta a proteção do alvo', () => {
    expect(wearDefenderGear(armed, attack(19), ITEMS)).toBeNull()
    expect(wearDefenderGear(armed, attack(20), ITEMS)!.message).toContain(getWornItems(armed, ITEMS)[0]!.item.name)
  })

  it('item quebrado perde os bônus, e o conserto devolve só uma vez', () => {
    const boots = { id: 'x', name: 'Botas', stats: { dex: 2 }, dp: 1, dpMax: 5 }
    const wearing = hero({ equipment: { Feet: boots }, tempModifiers: { dex: 2 } })
    const items = new Map([[boots.id, boots]])
    const broken = { ...wearing, ...wearDefenderGear(wearing, attack(20), items)!.changes }
    expect(getFinalAttribute(broken, 'dex')).toBe(10)
    const fixed = { ...broken, ...repairItem(broken, getWornItems(broken, items)[0]!, items, 'forge_skill').changes }
    expect(getFinalAttribute(fixed, 'dex')).toBe(12)
  })

  it('arma quebrada para de dar dano, e o conserto devolve', () => {
    const cracked = { ...armed, equipment: { 'Right Hand': { ...weapon, name: 'Arma', dp: 1 } } }
    const broken = { ...cracked, ...wearAttackerWeapon(cracked, attack(1), ITEMS)!.changes }
    expect(broken.weaponDamage).toBe('')
    const fixed = repairItem(broken, getWornItems(broken, ITEMS)[0]!, ITEMS, 'forge_skill')
    expect(fixed.changes.weaponDamage).toBe(weapon.damage)
  })
  it('só conserta quem tem Manutenção ou Forja e consegue agir', () => {
    const smith = { ...hero(), abilities: { legacy: 'forge_skill' } }
    expect(getRepairAbilities(smith)).toEqual(['forge_skill'])
    expect(getRepairAbilities({ ...hero(), abilities: { legacy: 'cook_skill' } })).toEqual([])
    expect(getRepairAbilities({ ...smith, effects: [{ id: 'locked' }] })).toEqual([])
  })

  it.each([[7, 0], [8, 5]])('Manutenção com 1d12 = %i deixa o item com %i de DP', (roll, dp) => {
    dice([roll, 12])
    const boots = { id: 'x', name: 'Botas', dp: 2, dpMax: 5 }
    const items = new Map([[boots.id, boots]])
    const wearing = hero({ equipment: { Feet: boots } })
    const fixed = { ...wearing, ...repairItem(wearing, getWornItems(wearing, items)[0]!, items, 'maintenance_skill').changes }
    expect(getWornItems(fixed, items)[0]!.dp).toBe(dp)
  })
})
