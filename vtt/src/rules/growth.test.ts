import { afterEach, describe, expect, it, vi } from 'vitest'
import { consumeItem } from './consumables.ts'
import { finishCooldowns, passCooldowns } from './abilityUses.ts'
import { speak } from './catchphrase.ts'
import { getFinalAttribute } from './attributes.ts'
import { rollDamage } from './combat.ts'
import { endTurn, rollInactivation, startTurn } from './effectTurns.ts'
import { rollTest } from './effects.ts'
import type { ActiveEffect } from './effects.ts'
import type { Entity } from './entity.ts'
import { canTransevolve, evolve, listEvolutions } from './evolution.ts'
import type { Evolver, GameClass } from './evolution.ts'
import { getTravelBonus, longMovement } from './movement.ts'
import { loadCatalog } from '../server/catalog.ts'
import { readFileSync, readdirSync } from 'node:fs'

const { items, skills, goods } = loadCatalog()
const folder = new URL('../../database/infodata/classes/', import.meta.url)
const classes = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  .filter(file => file.endsWith('.json'))
  .map(file => JSON.parse(readFileSync(new URL(file, folder), 'utf8')) as GameClass)

const lift = (faces: number, ...values: number[]) => {
  const spy = vi.spyOn(Math, 'random')
  values.forEach(value => spy.mockReturnValueOnce((value - 0.5) / faces))
}
const hero = (extra: object = {}): Entity & { effects: ActiveEffect[] } => ({
  entityType: 'hero', hp: 5, attributes: { vit: 10, frc: 10, res: 10, pre: 10, crm: 10 }, effects: [], ...extra,
})
const drink = (entity: Entity, id: string, inCombat = false) => {
  const result = consumeItem({ ...entity, inventory: [{ id, name: id, type: 'misc', quantity: 1 }] }, id, items, { inCombat })!
  const [changes, refusal] = 'refusal' in result ? [{}, result.refusal] : [result.changes, undefined]
  return { refusal, entity: { ...entity, ...changes } as ReturnType<typeof hero> }
}

afterEach(() => vi.restoreAllMocks())

describe('frase de efeito', () => {
  const phrase = { 'pt-br': 'Vamos!', attribute_id: 'frc', value: 2 }

  it('soma no resultado do atributo escolhido por 2 turnos', () => {
    const spoken = speak(hero({ catchphrase: phrase }))
    let entity = { ...hero(), ...spoken.changes } as Entity
    expect(rollTest(entity, { attribute: 'frc' }).modifier).toBe(2)
    expect(rollTest(entity, { attribute: 'pre' }).modifier).toBe(0)
    entity = { ...entity, ...endTurn(entity).changes }
    expect(rollTest(entity, { attribute: 'frc' }).modifier).toBe(2)
    entity = { ...entity, ...endTurn(entity).changes }
    expect(rollTest(entity, { attribute: 'frc' }).modifier).toBe(0)
  })

  it('pede o atributo no coringa', () => {
    const wild = hero({ catchphrase: { ...phrase, attribute_id: '', value: 1 } })
    expect(speak(wild).refusal).toBeTruthy()
    expect(speak(wild, 'int').changes!.effects!.at(-1)!.tests).toEqual([{ attribute: 'int', value: 1 }])
  })

  it('só repete com mais de 16 e volta no fim do combate', () => {
    const base = hero({ catchphrase: phrase })
    const spoken = { ...base, ...speak(base).changes } as Entity
    expect(speak(spoken).refusal).toContain('neste turno')
    const next = { ...base, abilityUses: passCooldowns(spoken)! }
    lift(20, 16)
    expect(speak(next).changes).not.toHaveProperty('effects')
    lift(20, 17)
    expect(speak(next).changes).toHaveProperty('effects')
    expect(finishCooldowns(next)).toEqual({})
  })
})

describe('evolução de classe', () => {
  const guardian: Evolver = { classId: 'guardian', level: 5, abilities: { legacy: 'chord', active: { 1: 'dawn_song', 2: '' }, passive: {}, myth: '' } }

  it('leva cada classe evoluída a uma origem e a um Legado que existem', () => {
    const ids = new Set(classes.map(({ id }) => id))
    for (const { id, evolved_class: origin, legacyAbilityId } of classes.filter(option => option.evolved_class?.isevolved)) {
      expect(origin!.class_base_id.every(base => ids.has(base)), id).toBe(true)
      if (legacyAbilityId) expect(skills.getAbility(legacyAbilityId), id).not.toBeNull()
    }
  })

  it('troca os multiplicadores, guarda o Legado antigo e ganha o novo', () => {
    const [altruist] = listEvolutions(guardian, classes)
    expect(evolve(guardian, altruist!)).toMatchObject({
      classId: 'altruist', multipliers: altruist!.multipliers, abilities: { legacy: altruist!.legacyAbilityId, active: { 1: 'dawn_song', 2: 'chord' } },
    })
  })

  it('não inventa evolução para quem não tem uma nos arquivos', () => {
    for (const classId of ['bard', 'sales_person', 'monk', 'defender', 'cultist']) expect(listEvolutions({ classId, level: 5 }, classes), classId).toEqual([])
  })

  it('não repete o Legado quando a classe nova usa o mesmo', () => {
    const summoner = { classId: 'summoner', level: 5, abilities: { legacy: 'evoke_energy', active: { 1: '' } } }
    const target = listEvolutions(summoner, classes).find(({ id }) => id === 'elementalist')!
    expect(evolve(summoner, target).abilities).toEqual(summoner.abilities)
  })

  it('espera o nível 5 e não evolui o Reptiliano', () => {
    expect(listEvolutions({ ...guardian, level: 4 }, classes)).toEqual([])
    expect(listEvolutions({ classId: 'reptilian', level: 9 }, classes)).toEqual([])
  })

  it('só abre a TransEvolução no nível 10 com soma acima de 43', () => {
    const attributes = { vit: 20, frc: 23 }
    expect(canTransevolve({ level: 10, attributes })).toBe(false)
    expect(canTransevolve({ level: 10, attributes: { ...attributes, dex: 1 } })).toBe(true)
  })
})

describe('itens com efeito', () => {
  it('aplica as poções na ficha', () => {
    expect(getFinalAttribute(drink(hero(), 'strength_potion').entity, 'frc')).toBe(12)
    expect(getFinalAttribute(drink(hero({ attributes: { frc: 0 } }), 'strength_potion').entity, 'frc')).toBe(0)
    const hiding = drink(hero(), 'shadow_potion').entity
    expect(rollTest(hiding, { attribute: 'dex', action: 'stealth' }).modifier).toBe(2)
    expect(rollTest(hiding, { attribute: 'dex' }).modifier).toBe(0)
  })

  it('dobra o dano com a Poção do Dobro', () => {
    lift(4, 3, 3)
    const plain = rollDamage(hero(), 'ranged', 1).damage
    expect(rollDamage(drink(hero(), 'double_potion').entity, 'ranged', 1).damage).toBe(plain * 2)
  })

  it('encerra o efeito certo', () => {
    const bleeding = hero({ effects: [{ id: 'bleeding', name: 'Sangramento' }, { id: 'nausea', name: 'Náusea' }] })
    expect(drink(bleeding, 'bandages').entity.effects.map(({ id }) => id)).toEqual(['nausea'])
    expect(drink(bleeding, 'nasal_serum').entity.effects.map(({ id }) => id)).toEqual(['bleeding'])
  })

  it('recusa a Fruta Bati em combate', () => {
    expect(drink(hero(), 'bati_fruit', true).refusal).toBeTruthy()
    expect(drink(hero(), 'bati_fruit').entity.hp).toBe(6)
  })

  it('gasta o Cigarro no primeiro teste de Ansiedade', () => {
    const anxiety = { id: 'anxiety', name: 'Ansiedade', category: 'psicologico_ativo', turnsActive: 5 }
    const smoker = drink(hero({ effects: [anxiety] }), 'cigarettes').entity
    expect(rollInactivation(smoker, 'anxiety').bonus).toBe(4)
    expect(rollInactivation(smoker, 'fear').bonus).toBe(2)
    lift(20, 1, 20)
    expect(startTurn(smoker).changes.effects!.map(({ id }) => id)).toEqual(['anxiety'])
  })

  it('soma 1 km com a Bússola', () => {
    expect(longMovement(1, 0, getTravelBonus({ inventory: [{ id: 'compass' }] }))).toBe(2)
  })

  it('cobra pelo DP e pelos atributos', () => {
    const priceOf = (id: string) => items.find(item => item.id === id)!.price
    expect(['sword_de_steel', 'club', 'crocohog_shoes', 'straw_basket', 'xarope'].map(priceOf)).toEqual([180, 130, 220, 1, 15])
    expect(goods.get('elixir_da_vida')).toMatchObject({ cost: 5000 })
    expect(goods.has('silk_shirt')).toBe(false)
  })
})
