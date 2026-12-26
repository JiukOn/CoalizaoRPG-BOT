import { describe, expect, it } from 'vitest'
import { estimateThreat } from './encounter.ts'
import type { Entity } from './entity.ts'

const fighter = (entityType: string, strength: number, hp: number): Entity => ({
  entityType,
  hp,
  maxHp: hp,
  weaponDamage: '1d4',
  attributes: { vit: 10, dex: 10, crm: 10, frc: strength, int: 10, res: 10, pre: 0, enr: 10 },
})

describe('perigo do combate', () => {
  it('não estima sem os dois lados de pé', () => {
    expect(estimateThreat([fighter('hero', 10, 10)])).toEqual({ level: null, label: 'Sem inimigos' })
    expect(estimateThreat([fighter('hero', 10, 0), fighter('creature', 10, 10)])).toEqual({ level: null, label: 'Sem heróis de pé' })
  })

  it('cresce com a força e o número de inimigos', () => {
    const hero = fighter('hero', 14, 20)
    expect(estimateThreat([hero, hero, hero, fighter('creature', 4, 5)]).level).toBe('trivial')
    expect(estimateThreat([hero, fighter('creature', 14, 20)]).level).toBe('challenging')
    expect(estimateThreat([hero, ...Array.from({ length: 3 }, () => fighter('creature', 14, 20))]).level).toBe('deadly')
  })

  it('conta NPC com classe como inimigo, e não como herói', () => {
    expect(estimateThreat([{ ...fighter('npc', 10, 10), classId: 'guardian' }]).label).toBe('Sem heróis de pé')
  })
})
