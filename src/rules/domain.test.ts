import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_DOMAIN, breakUnion, canStartWar, celebrate, collectTribute, commandLeft, dailyRations, extractResources, freeTroops,
  gatherInformation, keepOrder, mobilize, passDay, pay, resizeTroops, restoreCommand, roleLimit,
} from './domain.ts'
import type { DomainState } from './domain.ts'

const leader = { attributes: { int: 15, crm: 10, pre: 5 } }

function domain(changes: Partial<DomainState> = {}): DomainState {
  return { ...EMPTY_DOMAIN, troops: 100, rations: 100, ...changes, roles: { ...EMPTY_DOMAIN.roles, ...changes.roles } }
}

function dice(...rolls: [number, number][]) {
  const spy = vi.spyOn(Math, 'random')
  rolls.forEach(([value, faces]) => spy.mockReturnValueOnce((value - 0.5) / faces))
}

afterEach(() => vi.restoreAllMocks())

describe('Pontos de Comando', () => {
  it('são o bônus de INT mais o de CRM e recusam ordem sem saldo', () => {
    const spent = pay(domain(), leader, 'mobilization')!
    expect(commandLeft(spent, leader)).toBe(2)
    expect(pay(spent, leader, 'production')).toBeNull()
  })

  it('voltam pela metade em viagem e inteiros no domínio ou com feito heroico', () => {
    const spent = domain({ spent: 5, daysAway: 2 })
    expect(commandLeft(restoreCommand(spent, leader, 'rest').state, leader)).toBe(2)
    expect(commandLeft(restoreCommand(spent, leader, 'heroic').state, leader)).toBe(5)
    expect(commandLeft(restoreCommand({ ...spent, daysAway: 0 }, leader, 'rest').state, leader)).toBe(5)
  })
})

describe('tropas e guerra', () => {
  it('limita o combate a 60% e só a tropa ativa come', () => {
    const state = domain({ size: 'large', roles: { combat: 10, information: 20 } as DomainState['roles'] })
    expect(roleLimit(state, 'combat')).toBe(60)
    expect(roleLimit(state, 'defense')).toBe(70)
    expect(dailyRations(state)).toBe(20)
  })

  it('pede metade das rações estimadas para começar', () => {
    const roles = { combat: 50 } as DomainState['roles']
    expect(canStartWar(domain({ roles, warDays: 4 }))).toBe(true)
    expect(canStartWar(domain({ roles, warDays: 5 }))).toBe(false)
  })

  it('as baixas nunca deixam funções com mais gente do que a tropa', () => {
    const state = resizeTroops(domain({ roles: { combat: 60, defense: 40 } as DomainState['roles'] }), 33)
    expect(freeTroops(state)).toBeGreaterThanOrEqual(0)
    expect(state.roles.combat).toBeLessThanOrEqual(19)
  })

  it('sem comida e sem integridade, a tropa fica com Fraqueza', () => {
    dice([11, 20])
    const { state } = passDay(domain({ atWar: true, rations: 3, roles: { combat: 10 } as DomainState['roles'] }), leader, false)
    expect(state).toMatchObject({ rations: 0, weakDays: 1 })
  })
})

describe('ordens', () => {
  it('a mobilização calcula os dias pela movimentação em grupo', () => {
    dice([1, 4], [4, 4])
    expect(mobilize(domain(), 10, 2, 5).message).toContain('5 dias')
    expect(mobilize(domain(), 10, 2, 5).message).toContain('2 dias')
  })

  it('a espionagem soma 1 a cada 10 soldados e pode custar vidas', () => {
    dice([9, 20], [11, 20], [2, 4])
    const { state, message } = gatherInformation(domain({ roles: { information: 20 } as DomainState['roles'] }), leader, 'pre', 12, true)
    expect(message).toContain('9 + 3 = 12 contra 12. A informação chegou.')
    expect(state).toMatchObject({ troops: 90, roles: { information: 0 } })
  })

  it('tributo, extração desastrosa e celebração mudam o domínio', () => {
    expect(collectTribute(domain(), 'ENR').state.troops).toBe(90)
    dice([1, 20])
    expect(extractResources(domain(), leader, 20).state).toMatchObject({ ouris: 4, troops: 90, weakDays: 1 })
    expect(celebrate(domain()).state).toMatchObject({ rations: 90, celebrated: true })
  })

  it('a celebração dá Vantagem uma vez só', () => {
    dice([2, 20], [17, 20])
    const { state, message } = keepOrder(domain({ celebrated: true }), leader)
    expect(message).toContain('17 + 3 contra 18. O domínio está estável.')
    expect(state.celebrated).toBe(false)
  })
})

describe('ausência e dissidência', () => {
  it('falhar na estabilidade traz um efeito por 1d4 dias', () => {
    dice([10, 20], [1, 20], [3, 4])
    expect(passDay(domain(), leader, true).state).toMatchObject({ daysAway: 1, effects: [{ name: 'Medo', days: 3 }] })
  })

  it('o 1 traz o golpe, e a dificuldade cresce até retomar o poder', () => {
    dice([1, 20], [13, 20], [15, 20])
    const coup = passDay(domain(), leader, true).state
    const worse = passDay(coup, leader, true).state
    expect([coup.coup, worse.coup]).toEqual([true, true])
    expect(passDay(worse, leader, true).state).toMatchObject({ coup: false, daysAway: 3 })
  })

  it('a dissidência pode ser limpa, traumática ou virar guerra civil', () => {
    dice([15, 20], [10, 20], [20, 20], [5, 20], [10, 20], [1, 20])
    expect(breakUnion(domain(), leader, 0, 200).state.troops).toBe(120)
    expect(breakUnion(domain(), leader, 0, 200).state.troops).toBe(50)
    const traitor = breakUnion(domain(), leader, 0, 200).state
    expect(commandLeft(traitor, leader)).toBe(0)
    expect(restoreCommand(traitor, leader, 'heroic').state).toBe(traitor)
  })
})
