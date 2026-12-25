import { describe, expect, it } from 'vitest'
import { ATTRIBUTE_KEYS, mapAttributes } from './attributes.ts'
import { describeCombat, scaleCreature, sumAttributes } from './creatureForge.ts'
import type { CreatureModel } from './creatureForge.ts'
import { generateDungeon } from './dungeon.ts'
import { generateNpc } from './npcGenerator.ts'
import type { NpcCatalog } from './npcGenerator.ts'
import type { Random } from './random.ts'

function seeded(seed: number): Random {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

const catalog: NpcCatalog = {
  classes: [
    { id: 'defender', name: 'Defensor', minLevel: 1, multipliers: { ...mapAttributes(() => 1), vit: 2 } },
    { id: 'priest', name: 'Sacerdote', minLevel: 5, multipliers: mapAttributes(() => 1) },
  ],
  species: [{ id: 'elf', name: 'Elfo' }],
  personalities: [{ id: 'gentle', name: 'gentil' }],
  items: [
    { id: 'club', name: 'Porrete', slot: 'Right Hand', stats: { frc: 1 }, damage: '1d4' },
    { id: 'hammer', name: 'Martelo', slot: 'Right Hand', stats: {}, damage: '1d4 + 3' },
    { id: 'void', name: 'Espada do Vazio', slot: 'Right Hand', stats: {}, damage: '2d4 + 4' },
    { id: 'hat', name: 'Chapéu', slot: 'Head', stats: { vit: 1 }, damage: null },
  ],
}

describe('gerador de NPC', () => {
  it.each([[1, 25], [2, 28], [5, 35], [10, 48]])('distribui os pontos do nível %i', (level, points) => {
    const npc = generateNpc(catalog, { level }, seeded(level))
    expect(ATTRIBUTE_KEYS.reduce((sum, key) => sum + npc.attributes[key], 0)).toBe(points)
  })

  it('calcula a vida pela Vitalidade final, com classe e item', () => {
    const npc = generateNpc(catalog, { level: 1, classId: 'defender' }, seeded(3))
    expect(npc.maxHp).toBe(npc.attributes.vit * 2 + 1)
    expect(npc.hp).toBe(npc.maxHp)
  })

  it('só usa classe evoluída a partir do nível 5', () => {
    for (let seed = 1; seed < 40; seed += 1) {
      expect(generateNpc(catalog, { level: 4, classId: 'priest' }, seeded(seed)).classId).toBe('defender')
    }
    expect(generateNpc(catalog, { level: 5, classId: 'priest' }, seeded(1)).classId).toBe('priest')
  })

  it('não entrega arma forte demais para o nível', () => {
    for (let seed = 1; seed < 40; seed += 1) {
      expect(generateNpc(catalog, { level: 1 }, seeded(seed)).weaponDamage).toBe('1d4')
    }
  })
})

describe('forja de criaturas', () => {
  const model = (id: string, level: number, value: number): CreatureModel =>
    ({ id, name: id, level, attributes: { ...mapAttributes(() => value), enr: 0 } })
  const bestiary = [model('a', 1, 2), model('b', 3, 6)]

  it('mantém a ficha original no mesmo nível', () => {
    expect(scaleCreature(bestiary[0]!, 1, bestiary)).toEqual(bestiary[0]!.attributes)
  })

  it('acompanha a média do bestiário entre os níveis', () => {
    expect(sumAttributes(scaleCreature(bestiary[0]!, 2, bestiary))).toBe(28)
    expect(scaleCreature(bestiary[0]!, 3, bestiary).enr).toBe(0)
  })

  it('usa os bônus do Ficha.txt na defesa e no dano', () => {
    const combat = describeCombat({ ...mapAttributes(() => 0), vit: 12, frc: 22, res: 10 })
    expect(combat).toEqual({ maxHp: 12, maxEnr: 0, physicalDefense: 4, energyDefense: 2, unarmedDamage: '1d4 + 2' })
  })
})

describe('gerador de masmorra', () => {
  it.each([[3, 50], [7, 50], [10, 50], [6, 100], [10, 300]])('liga %i salas por portas com grade de %i', (rooms, cell) => {
    for (let seed = 1; seed < 30; seed += 1) {
      const { walls, notes } = generateDungeon({ size: 3000, cell, rooms, creatures: ['Areat'] }, seeded(seed))
      expect(notes).toHaveLength(rooms)
      expect(notes[0]).toMatchObject({ title: 'Entrada', creature: null })
      expect(notes.slice(1).every(note => note.creature === 'Areat')).toBe(true)
      expect(walls.filter(wall => wall.isDoor)).toHaveLength(rooms)
      expect(walls.every(wall => [wall.x1, wall.y1, wall.x2, wall.y2].every(value => value >= 0 && value <= 3000))).toBe(true)
      expect(new Set(walls.map(wall => [wall.x1, wall.y1, wall.x2, wall.y2].join())).size).toBe(walls.length)
    }
  })
})
