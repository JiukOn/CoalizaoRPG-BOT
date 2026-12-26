import { describe, expect, it } from 'vitest'
import { mapAttributes } from '../../../rules/attributes.ts'
import { addAbility, chooseClass, getPointsLeft, keepText, removeAbility, toHeroChanges, toHeroDraft } from './draft.ts'

const FINDERS = {
  toSpeciesId: (value: unknown) => String(value ?? '').toLowerCase(),
  toTendencies: (value: unknown) => (Array.isArray(value) ? value.map(String) : []),
}

const makeClass = (id: string, legacyAbilityId: string, lockEnr = false) => ({ id, name: id, multipliers: mapAttributes(() => 2), legacyAbilityId, lockEnr })

describe('habilidades da ficha', () => {
  it('ocupa o primeiro espaço livre do grupo certo', () => {
    const slots = { legacy: 'a', active: { 1: 'b', 2: '' }, passive: {}, myth: '' }
    expect(addAbility(slots, 'c', 'active')).toMatchObject({ active: { 1: 'b', 2: 'c' } })
    expect(addAbility(slots, 'd', 'passive')).toMatchObject({ passive: { 1: 'd' } })
    expect(addAbility(slots, 'm', 'myth')).toMatchObject({ myth: 'm' })
    expect(addAbility(undefined, 'c', 'active')).toMatchObject({ active: { 1: 'c' } })
  })

  it('tira a habilidade de onde ela estiver', () => {
    expect(removeAbility({ legacy: 'a', active: { 1: 'b' }, passive: { 1: 'c' }, myth: '' }, 'b')).toMatchObject({ legacy: 'a', active: { 1: '' }, passive: { 1: 'c' } })
    expect(removeAbility(['a', { id: 'b' }], 'b')).toEqual(['a'])
  })
})

describe('chooseClass', () => {
  it('troca o Legado da classe antiga pelo da nova', () => {
    const mage = makeClass('mage', 'spark')
    const draft = chooseClass(toHeroDraft(null, FINDERS), mage, undefined)
    expect(draft).toMatchObject({ classId: 'mage', abilities: { legacy: 'spark' }, multipliers: { vit: 2 } })
    expect(chooseClass(draft, makeClass('knight', 'guard'), mage).abilities).toMatchObject({ legacy: 'guard' })
  })

  it('preserva um Legado que não veio da classe', () => {
    const draft = toHeroDraft({ classId: 'mage', abilities: { legacy: 'gift' } }, FINDERS)
    expect(chooseClass(draft, makeClass('knight', 'guard'), makeClass('mage', 'spark')).abilities).toMatchObject({ legacy: 'gift' })
  })

  it('zera a energia de quem não tem classe', () => {
    const draft = toHeroDraft({ attributes: { enr: 4 } }, FINDERS)
    expect(chooseClass(draft, makeClass('none', '', true), undefined).attributes.enr).toBe(0)
  })
})

describe('ficha do herói', () => {
  it('lê o formato antigo e guarda só o que mudou no texto', () => {
    const hero = { name: { 'pt-br': 'Fifo', 'en-us': 'Fifo' }, speciesPrimary: 'Human', speciesSecondary: 'Elf', backstory: 'Veio de longe.', catchphrase: { 'pt-br': 'Vamos!', 'en-us': 'Go!', attribute_id: 'frc', value: 2 } }
    const draft = toHeroDraft(hero, FINDERS)
    expect(draft).toMatchObject({ name: 'Fifo', species: 'human', species2: 'elf', history: 'Veio de longe.', catchphraseAttribute: 'frc' })
    expect(toHeroChanges(draft, hero)).toMatchObject({ name: hero.name, catchphrase: hero.catchphrase })
    expect(toHeroChanges({ ...draft, name: 'Fifi ' }, hero).name).toBe('Fifi')
    expect(toHeroChanges({ ...draft, catchphrase: '' }, hero).catchphrase).toBe('')
  })

  it('conta os pontos que faltam no nível', () => {
    const { level, attributes } = toHeroDraft(null, FINDERS)
    const total = getPointsLeft({ level, attributes })
    expect(total).toBeGreaterThan(0)
    expect(getPointsLeft({ level, attributes: { ...attributes, vit: total } })).toBe(0)
  })
})

describe('keepText', () => {
  it('mantém a tradução quando o texto não mudou', () => {
    const name = { 'pt-br': 'Lobo', 'en-us': 'Wolf' }
    expect(keepText(name, 'Lobo')).toBe(name)
    expect(keepText(name, 'Loba')).toBe('Loba')
  })
})
