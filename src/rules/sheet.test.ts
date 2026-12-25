import { describe, expect, it } from 'vitest'
import { movementRange, shortMovement } from './movement.ts'
import { BASE_AURAS } from '@data/auras/index.js'
import { activateAura, auraRange } from './auras.ts'
import { applyRest } from './rest.ts'

describe('movimentação curta', () => {
  it.each([[1, 3, 4], [2, 3, 10], [3, 3, 10], [4, 3, 12], [4, 0, 4], [2, 1, 4]])('dado %i com bônus %i anda %i m', (d4, bonus, meters) => {
    expect(shortMovement(d4, bonus)).toBe(meters)
  })

  it('nunca deixa o melhor resultado abaixo do pior', () => {
    expect(movementRange(0)).toEqual({ sureMeters: 4, bestMeters: 4 })
    expect(movementRange(4)).toEqual({ sureMeters: 4, bestMeters: 16 })
  })
})

describe('descanso', () => {
  const tired = { hp: 5, maxHp: 14, enr: 2, maxEnr: 6, attributeLosses: { res: 1, frc: 3 } }

  it.each([
    [1, { hp: 5, enr: 2, attributeLosses: { res: 2, frc: 3 } }],
    [2, { hp: 6, enr: 3, attributeLosses: { res: 1, frc: 3 } }],
    [9, { hp: 6, enr: 3, attributeLosses: { res: 1, frc: 3 } }],
    [10, { hp: 6, enr: 3, attributeLosses: { frc: 2 } }],
    [13, { hp: 10, enr: 4, attributeLosses: { frc: 1 } }],
    [19, { hp: 10, enr: 4, attributeLosses: { frc: 1 } }],
    [20, { hp: 14, enr: 6, attributeLosses: {} }],
  ])('aplica a tabela do Ficha.txt no resultado %i', (d20, changes) => {
    expect(applyRest(tired, d20).changes).toEqual(changes)
  })

  it('não passa do máximo', () => {
    expect(applyRest({ ...tired, hp: 14, enr: 6 }, 10).changes).toMatchObject({ hp: 14, enr: 6 })
  })
})

describe('auras', () => {
  it('alcança 6 metros mais o nível', () => {
    expect(auraRange(3)).toBe(9)
  })

  it('cobra 1d4 de XP sem ficar abaixo de zero', () => {
    expect(activateAura('voluntary', 10, () => 0.99).xp).toBe(6)
    expect(activateAura('voluntary', 2, () => 0.99).xp).toBe(0)
  })

  it('não cobra XP na ativação involuntária', () => {
    expect(activateAura('involuntary', 10, () => 0.99)).toEqual({ xp: 10, note: 'Ativação involuntária: 1d20 = 20, maior que 12.' })
  })

  it('traz as dez auras do Ficha.txt com efeito', () => {
    expect(BASE_AURAS).toHaveLength(10)
    expect(BASE_AURAS.every(aura => aura.effect['pt-br'])).toBe(true)
  })
})
