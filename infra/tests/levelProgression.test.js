import { describe, it, expect } from 'vitest'
import { applyLevelUp, calculateLevelProgress, getLevelPoints } from '../../shared/utils/levelProgression.js'

describe('Level Progression System', () => {
  it('needs 20 XP per current level', () => {
    expect(calculateLevelProgress(19, 1).canLevelUp).toBe(false)
    expect(calculateLevelProgress(20, 1).canLevelUp).toBe(true)
    expect(calculateLevelProgress(59, 7).nextLevelXp).toBe(140)
  })

  it('stops at level 10', () => {
    expect(calculateLevelProgress(999, 10)).toMatchObject({ canLevelUp: false, nextLevelXp: null })
  })

  it('gives the points of the Ficha table', () => {
    expect([2, 3, 4, 5].map(getLevelPoints)).toEqual([3, 2, 3, 2])
  })

  it('raises life by the final VIT and keeps the damage taken', () => {
    const hero = {
      entityType: 'hero', level: 1, xp: 25, hp: 9,
      attributes: { vit: 8, enr: 4 }, multipliers: { vit: 1.5 },
    }
    const updated = applyLevelUp(hero, { attributeIncreases: { vit: 2 } })
    expect(updated).toMatchObject({ level: 2, xp: 5, maxHp: 15, hp: 12, maxEnr: 4 })
  })
})
