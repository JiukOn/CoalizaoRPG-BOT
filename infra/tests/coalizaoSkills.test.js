import { describe, it, expect } from 'vitest'
import {
  COALIZAO_SKILLS,
  castCoalizaoSkill,
  getCastableSkills,
  getPassiveSkills,
} from '../../shared/utils/coalizaoSkills.js'

describe('Coalizão Canonical Skills System', () => {
  it('contains core active and legacy skills', () => {
    expect(COALIZAO_SKILLS.energy_blade).toBeDefined()
    expect(COALIZAO_SKILLS.seismic_shockwave).toBeDefined()
    expect(COALIZAO_SKILLS.blade_skill).toBeDefined()
    expect(COALIZAO_SKILLS.aimed_shot).toBeDefined()
  })

  it('casts skill when entity has sufficient ENR', () => {
    const hero = { name: 'Aurelio', enr: 4, effects: [] }
    const res = castCoalizaoSkill(hero, 'energy_blade')

    expect(res.success).toBe(true)
    expect(res.updatedPlayer.enr).toBe(3) // 4 - 1
    expect(res.updatedPlayer.effects.length).toBe(1)
    expect(res.updatedPlayer.effects[0].id).toBe('energy_blade')
    expect(res.updatedPlayer.effects[0].turnsRemaining).toBe(3)
  })

  it('rejects casting when ENR is insufficient', () => {
    const exhaustedHero = { name: 'Aurelio', enr: 0, effects: [] }
    const res = castCoalizaoSkill(exhaustedHero, 'energy_blade')

    expect(res.success).toBe(false)
    expect(res.message).toContain('Energia insuficiente')
    expect(exhaustedHero.enr).toBe(0)
  })

  it('only offers the skills on the hero sheet', () => {
    const hero = { abilities: { legacy: 'chord', active: { 1: 'dawn_song', 2: '' }, passive: { 1: 'luck' }, myth: '' } }
    expect(getCastableSkills(hero).map(skill => skill.id)).toEqual(['chord', 'dawn_song'])
    expect(getCastableSkills({})).toEqual([])
  })

  it('separates the passive skills on the sheet', () => {
    const hero = { abilities: { legacy: 'chord', active: {}, passive: { 1: 'luck' }, myth: '' } }
    expect(getPassiveSkills(hero).map(skill => skill.id)).toEqual(['luck'])
  })

  it('keeps custom skills that exist only on the sheet', () => {
    const hero = { name: 'Ethan', enr: 5, abilities: [{ id: 'solo', name: 'Solo Final', category: 'active', cost: '2 ENR' }] }
    const res = castCoalizaoSkill(hero, 'solo', 'Abismo')
    expect(res.changes).toEqual({ enr: 3 })
    expect(res.message).toContain('usou **Solo Final** em **Abismo**')
  })

  it('renews the effect instead of stacking it', () => {
    const once = castCoalizaoSkill({ name: 'Aurelio', enr: 4 }, 'energy_blade').updatedPlayer
    expect(castCoalizaoSkill(once, 'energy_blade').updatedPlayer.effects).toHaveLength(1)
  })

  it('does not charge energy that the rules do not ask for', () => {
    expect(COALIZAO_SKILLS.seismic_shockwave.enrCost).toBe(0)
    expect(COALIZAO_SKILLS.magic_reinforcement.enrCost).toBe(1)
    expect(COALIZAO_SKILLS.blood_contract.otherCost).toBe('10 XP')
  })
})
