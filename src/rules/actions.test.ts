import { afterEach, describe, expect, it, vi } from 'vitest'
import { BASE_ITEMS } from '@data/items/index.js'
import { castCoalizaoSkill } from '../../shared/utils/coalizaoSkills.js'
import { resolvePlayerAttack } from '../../shared/utils/sessionRules.js'
import { finishCooldowns, releaseAbility } from './abilityUses.ts'
import { resolveAttack } from './combat.ts'
import { endTurn } from './effectTurns.ts'
import type { Entity } from './entity.ts'
import type { Item } from './equipment.ts'
import { investigate } from './investigation.ts'
import { findLauncher, isOutOfProjectiles, listProjectiles, spendProjectile } from './projectiles.ts'

const ITEMS = new Map((BASE_ITEMS as (Item & { id: string })[]).map(item => [item.id, item]))

function dice(...rolls: [number, number][]) {
  const spy = vi.spyOn(Math, 'random')
  rolls.forEach(([value, faces]) => spy.mockReturnValueOnce((value - 0.5) / faces))
}

afterEach(() => vi.restoreAllMocks())

describe('recarga das habilidades', () => {
  const caster = (abilityUses = {}) => ({ name: 'Kira', enr: 5, abilities: ['flames', 'thorny_defense', 'oracle'], abilityUses })

  it('recarrega pelo número de turnos da habilidade', () => {
    let hero = castCoalizaoSkill(caster(), 'thorny_defense').updatedPlayer as Entity
    for (const left of [3, 2, 1]) {
      expect(hero.abilityUses).toEqual({ thorny_defense: { cooldown: left } })
      expect(castCoalizaoSkill(hero, 'thorny_defense').success).toBe(false)
      hero = { ...hero, ...endTurn(hero).changes }
    }
    expect(castCoalizaoSkill(hero, 'thorny_defense').success).toBe(true)
  })

  it('uso único não volta com o fim do combate, só pela mão do Mestre', () => {
    const { updatedPlayer } = castCoalizaoSkill(caster({ flames: { cooldown: 1 } }), 'oracle')
    const rested = { ...updatedPlayer, abilityUses: finishCooldowns(updatedPlayer as Entity) }
    expect(rested.abilityUses).toEqual({ oracle: { spent: true } })
    expect(castCoalizaoSkill(rested, 'oracle').success).toBe(false)
    expect(releaseAbility(rested as Entity, 'oracle')).toEqual({})
  })
})

describe('projéteis', () => {
  const archer: Entity & { enr: number } = {
    id: 'h', tableId: 'h', entityType: 'hero', enr: 3, attributes: { vit: 10, pre: 0, frc: 0 },
    equipment: { 'Right Hand': 'war_bow' },
    inventory: [{ id: 'flechas_pesadas', quantity: 2 }, { id: 'compass', quantity: 1 }],
  }
  const [heavy] = listProjectiles(archer, ITEMS)
  const ready = { ...archer, projectile: heavy! }

  it('reconhece o arco, o alcance e só os projéteis da mochila', () => {
    expect(findLauncher(archer, ITEMS)).toMatchObject({ slot: 'Right Hand', range: 16 })
    expect(listProjectiles(archer, ITEMS)).toHaveLength(1)
  })

  it('usa o dano da flecha só no ataque à distância', () => {
    dice([15, 20], [2, 4], [15, 20], [2, 4])
    expect(resolveAttack({ attacker: ready, defender: { frc: 0 }, attackType: 'ranged' }).damage).toBe(6)
    expect(resolveAttack({ attacker: ready, defender: { frc: 0 }, attackType: 'melee' }).damage).toBe(2)
  })

  it('gasta uma por ataque e recusa quando acaba', () => {
    const once = { ...ready, ...spendProjectile(ready)!.changes }
    const empty = { ...once, ...spendProjectile(once)!.changes }
    expect([isOutOfProjectiles(once), isOutOfProjectiles(empty)]).toEqual([false, true])
    expect(empty.inventory).toEqual([{ id: 'compass', quantity: 1 }])
    const gameState = { entityMap: { h: empty, c: { id: 'c', entityType: 'creature', name: 'Lobo' } } }
    expect(resolvePlayerAttack({ gameState, characterId: 'h', playerName: 'A', targetId: 'c', attackType: 'ranged' })).toBeNull()
  })
})

describe('investigação', () => {
  it.each([[1, 'Desastre'], [5, 'incompleta'], [8, 'vaga'], [9, 'dificuldade 8'], [16, 'dificuldade 16'], [18, 'dificuldade 18']])('1d20 = %i traz "%s"', (roll, text) => {
    dice([roll, 20])
    expect(investigate({}, 'place', 'pre').message).toContain(text)
  })
})
