import { afterEach, describe, expect, it, vi } from 'vitest'
import { castCoalizaoSkill } from '../../shared/utils/coalizaoSkills.js'
import { distanceToLeave, escapeArea } from './area.ts'
import { distanceMeters, sufferAura, sustainAura } from './auras.ts'
import { getFinalAttribute } from './attributes.ts'
import { rollTest } from './effects.ts'
import { startTurn } from './effectTurns.ts'
import type { Entity } from './entity.ts'
import { groupMovement, longMovement } from './movement.ts'
import { rollPerception } from './stealth.ts'

function dice(...rolls: [number, number][]) {
  const spy = vi.spyOn(Math, 'random')
  rolls.forEach(([value, faces]) => spy.mockReturnValueOnce((value - 0.5) / faces))
}

const spend = (entity: Entity & { name?: string }) => castCoalizaoSkill(entity, 'energy_blade').updatedPlayer.enr as number
const ids = (effects: { id?: string }[] | null) => effects?.map(effect => effect.id)
const target: Entity = { attributes: { vit: 10, res: 20, frc: 30, dex: 10, int: 10, pre: 10, enr: 5 }, hp: 5 }

afterEach(() => vi.restoreAllMocks())

describe('auras em quem está no alcance', () => {
  it('Pesar causa Medo só em quem não passa em RES/2', () => {
    dice([9, 20], [10, 20])
    expect(sufferAura(target, 'sorrow').effects).toBeNull()
    expect(ids(sufferAura(target, 'sorrow').effects)).toEqual(['fear'])
  })

  it('Opressor usa o maior entre RES e FRC e fica com o pior dado', () => {
    dice([3, 20], [14, 20], [3, 20], [15, 20])
    expect(sufferAura(target, 'oppressor').effects).toBeNull()
    expect(ids(sufferAura(target, 'oppressor').effects)).toEqual(['weakness', 'slowness'])
  })

  it('não encurta um efeito sem prazo', () => {
    dice([20, 20])
    const afraid = { ...target, effects: [{ id: 'fear', name: 'Medo', turnsRemaining: null }] }
    expect(sufferAura(afraid, 'sorrow').effects).toEqual(afraid.effects)
  })

  it('Inspiração ajuda todos, e quem falha perde 1 de FRC ou DEX', () => {
    dice([20, 20], [1, 4])
    const inspired = { ...target, effects: sufferAura(target, 'inspiration').effects! }
    expect(getFinalAttribute(inspired, 'frc')).toBe(29)
    expect(rollTest(inspired, { attribute: 'int' }).modifier).toBe(2)
  })

  it('Caos atrapalha os outros, ajuda o portador e encarece a magia', () => {
    const cursed = { ...target, effects: sufferAura(target, 'chaos').effects! }
    const bearer = { ...target, effects: sustainAura(target, { id: 'aura_chaos', turnsRemaining: 2 }) }
    expect(rollTest(cursed, { attribute: 'frc' }).mode).toBe('disadvantage')
    expect(rollTest(bearer, { attribute: 'frc' })).toMatchObject({ mode: 'normal', modifier: 2 })
    expect(spend({ ...cursed, name: 'Kira', enr: 5 })).toBe(spend({ ...target, name: 'Kira', enr: 5 }) - 1)
  })

  it('Ocultação piora a busca pelo portador, e só por ele', () => {
    const seeker = { ...target, effects: sufferAura(target, 'concealment').effects! }
    const stealth = { active: true, mode: 'environment' as const, score: 10 }
    expect(rollPerception(seeker, { stealth, effects: [{ id: 'aura_concealment' }] })).toMatchObject({ mode: 'disadvantage', modifier: -3 })
    expect(rollPerception(seeker, { stealth }).mode).toBe('normal')
  })

  it('Regeneração cura 1 por turno e cobra 2 de ENR do portador', () => {
    const bearer = { ...target, enr: 5, effects: [{ id: 'aura_regeneration', turnsRemaining: 2 }] }
    expect(startTurn(bearer).changes).toMatchObject({ hp: 6, enr: 3 })
    expect(startTurn({ ...target, hp: 10, enr: 5, effects: [{ id: 'under_regeneration', turnsRemaining: 2 }] }).changes).not.toHaveProperty('hp')
  })

  it('mede a distância pela grade do mapa', () => {
    expect(distanceMeters({ mapX: 0, mapY: 0 }, { mapX: 300, mapY: 400 }, 50)).toBe(15)
    expect(distanceMeters({ mapX: 0, mapY: 0 }, {}, 50)).toBeNull()
  })
})

describe('ataque em área', () => {
  it.each([
    ['circle', { x: 150, y: 0 }, 1.5],
    ['line', { x: 100, y: 0 }, 0.8],
    ['cone', { x: 100, y: 0 }, 2.1],
  ] as const)('acha a saída mais próxima: %s', (shape, point, meters) => {
    expect(distanceToLeave({ shape, x: 0, y: 0, radiusPx: 200 }, point, 50)).toBe(meters)
  })

  it('só esquiva quem alcança a saída', () => {
    dice([1, 4], [4, 4], [20, 20], [4, 4], [5, 20])
    expect(escapeArea(target, 6, 12).escaped).toBe(false)
    expect(escapeArea(target, 6, 12).escaped).toBe(true)
    expect(escapeArea(target, 6, 12).escaped).toBe(false)
  })

  it('quem está travado é sempre atingido', () => {
    expect(escapeArea({ ...target, effects: [{ id: 'locked' }] }, 0, 1).escaped).toBe(false)
  })
})

describe('movimentação longa e em grupo', () => {
  it.each([[1, 1], [2, 1], [3, 5], [4, 5]])('1d4 = %i leva a %i km', (roll, kilometers) => {
    expect(longMovement(roll, 5)).toBe(kilometers)
  })

  it('o grupo anda pela menor ou pela maior DEX', () => {
    expect(groupMovement(1, [2, 5])).toEqual({ meters: 8, kilometers: 2 })
    expect(groupMovement(4, [2, 5])).toEqual({ meters: 20, kilometers: 5 })
    expect(groupMovement(4, [0])).toEqual({ meters: 4, kilometers: 1 })
  })
})
