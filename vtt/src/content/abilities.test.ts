import { describe, it, expect } from 'vitest'
import { BASE_ABILITIES } from '@data/skills/index.ts'
import { CLASS_DATA } from '@data/classes/index.ts'
import { formatRequirements, getAbility, getAbilityName, listAbilities } from './abilities.ts'
import { getAbilityGroup } from '../rules/skills.ts'
import { adoptAbilitySlots } from '../client/master/database/seedMerge.ts'

type Text = Record<'pt-br' | 'en-us', string>

interface HeroRecord {
  id: string
  abilities: { legacy: string, myth: string, active: Record<string, string>, passive: Record<string, string> }
}

const heroes = Object.values(import.meta.glob<HeroRecord>('../../database/infodata/heroes/*.json', { eager: true, import: 'default' }))
const numbers = (text: string) => (text.match(/\d+(?:d\d+)?/g) || []).sort()

describe('ability data', () => {
  it('keeps both languages with the same numbers', () => {
    for (const ability of BASE_ABILITIES) {
      const name = ability.name as Text
      const description = ability.description as Text
      expect(name['pt-br'], ability.id).toBeTruthy()
      expect(name['en-us'], ability.id).toBeTruthy()
      expect(numbers(description['en-us']), ability.id).toEqual(numbers(description['pt-br']))
    }
  })

  it('links evolutions and class legacies to real abilities', () => {
    for (const ability of BASE_ABILITIES) {
      const evolved = ability.evolved as { isevolved: boolean, skill_id: string }
      if (evolved.isevolved) expect(getAbility(evolved.skill_id), ability.id).toBeTruthy()
    }
    for (const item of CLASS_DATA) {
      if (!item.legacyAbilityId) continue
      expect(getAbilityGroup(getAbility(item.legacyAbilityId)), item.id).toBe('legacy')
    }
    const classIds = CLASS_DATA.map(item => item.id)
    for (const ability of BASE_ABILITIES) {
      if (ability.legacy?.islegacy) expect(classIds, ability.id).toContain(ability.legacy.class_id)
    }
    for (const item of CLASS_DATA) {
      for (const baseId of item.evolved_class?.class_base_id || []) expect(classIds, item.id).toContain(baseId)
    }
  })

  it('keeps every hero ability in the right slot', () => {
    for (const hero of heroes) {
      const { legacy, active, passive, myth } = hero.abilities
      if (legacy) expect(getAbilityGroup(getAbility(legacy)), hero.id).toBe('legacy')
      if (myth) expect(getAbilityGroup(getAbility(myth)), hero.id).toBe('myth')
      Object.values(passive).filter(Boolean).forEach(id => expect(getAbility(id)?.category, id).toBe('passive'))
      Object.values(active).filter(Boolean)
        .forEach(id => expect(getAbility(id)?.category, id).toBe('active'))
    }
  })

  it('formats names and requirements', () => {
    expect(getAbilityName('dawn_song')).toBe('Canção da Aurora')
    expect(getAbilityName('unknown_skill')).toBe('Unknown skill')
    expect(formatRequirements(getAbility('dawn_song'))).toBe('ENR 4, Instrumento Musical')
    expect(listAbilities({ legacy: 'chord', active: { 1: '' }, passive: { 1: 'luck' }, myth: '' }).map(a => a.group)).toEqual(['legacy', 'passive'])
    expect(listAbilities(['luck'])[0]?.group).toBe('passive')
  })

  it('fixes the slots of a kept hero only when the abilities are the same', () => {
    const seed = { id: 'ana', abilities: { legacy: 'swap', active: {}, passive: { 1: 'mental_barrier' }, myth: '' } }
    const old = { id: 'ana', hp: 3, abilities: { legacy: 'mental_barrier', active: { 1: 'swap' }, passive: {}, myth: '' } }
    expect(adoptAbilitySlots(old, seed)).toEqual({ id: 'ana', hp: 3, abilities: seed.abilities })
    const edited = { id: 'ana', abilities: { legacy: 'swap', active: { 1: 'fly' }, passive: {}, myth: '' } }
    expect(adoptAbilitySlots(edited, seed)).toBe(edited)
  })
})
