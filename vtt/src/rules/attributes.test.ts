import { describe, it, expect } from 'vitest'
import type { Entity } from './entity.ts'
import { getAttributeBonus, getCurrentHp, getFinalAttribute, getMaxHp } from './attributes.ts'

describe('attributeRules', () => {
  it.each([
    ['Ravi PRE', 15, 2, 2, 32, 6],
    ['Ravi FRC', 0, 1, 2, 0, 0],
    ['Polaris ENR', 5, 1.5, 8, 15.5, 3],
    ['Fifo VIT', 8, 2, 1, 17, 3],
    ['Kalina ENR', 0, 0, 0, 0, 0],
  ])('matches the Fichas spreadsheet for %s', (_name, base, multiplier, modifier, final, bonus) => {
    const hero = { attributes: { frc: base }, multipliers: { frc: multiplier }, tempModifiers: { frc: modifier } }
    expect(getFinalAttribute(hero, 'frc')).toBe(final)
    expect(getAttributeBonus(hero, 'frc')).toBe(bonus)
  })

  it('uses the final VIT as hero life and keeps the stored life of creatures', () => {
    const hero: Entity = { entityType: 'hero', attributes: { vit: 10 }, multipliers: { vit: 1.5 }, maxHp: 20 }
    expect(getMaxHp(hero)).toBe(15)
    expect(getCurrentHp(hero)).toBe(15)
    expect(getMaxHp({ entityType: 'creature', vit: 4, maxHp: 12 })).toBe(12)
    expect(getMaxHp({ entityType: 'creature', vit: 4 })).toBe(4)
  })
})
