import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { getFinalAttribute } from '../rules/attributes.ts'
import type { Entity } from '../rules/entity.ts'
import { toInventoryList } from '../rules/items.ts'
import { toTendencyList } from './tendencies.ts'

const root = fileURLToPath(new URL('../../database/infodata', import.meta.url))
const load = (folder: string) => new Map(readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
  .filter(file => file.endsWith('.json'))
  .map(file => JSON.parse(readFileSync(join(root, folder, file), 'utf8')))
  .map(record => [record.id, record]))

const heroes = load('heroes')
const items = load('items')
const skills = load('skills')
const classes = load('classes')
const species = load('species')
const auras = load('auras')
const personalities = load('personalities')
const tendencies = load('tendencies')

const KEYS = ['vit', 'dex', 'crm', 'frc', 'int', 'res', 'pre', 'enr'] as const
type Stats = Record<string, number>
const lower = (stats: Stats): Stats => Object.fromEntries(KEYS.map(key => [key, stats[key.toUpperCase()]!]))
const filled = (slots: Record<string, string> | undefined) => Object.values(slots || {}).filter(Boolean)

const SHEET = {
  ouruen: [6, 22, 24, 9.5, 2, 1, 1.5, 6, 2, 26],
  aurelio_calopsittus: [4, 2, 16, 2, 6, 6, 3, 10, 1, 6],
  polaris_ciemin: [6, 0, 24, 3, 6, 11, 16, 6, 2, 15.5],
  fifo_zante: [5, 55, 17, 6, 10, 13, 15, 6, 6, 0],
  ravi: [7, 59, 15, 5, 0, 0, 10, 0, 32, 15],
  ling_taw_nim: [4, 4, 12, 1, 1.5, 17, 1, 11, 2, 5],
  ethan: [4, 75, 9, 13, 4, 5, 7.5, 2, 4, 7],
  kalina_amster: [4, 79, 10.5, 4, 10, 10, 10, 1, 6, 0],
  edgar_gagarin: [3, 43, 7.5, 2, 3, 6, 8, 2, 8, 5],
  poskorks: [4, 34, 16, 7.5, 3, 20, 3, 3, 2, 1],
  lina: [2, 27, 6, 3, 4.5, 0.5, 5, 6, 4, 8],
  mystral: [1, 0, 4.5, 1, 2, 1.5, 10, 8, 7.5, 3],
  kira: [1, 0, 4, 10, 2, 6, 1, 4.5, 4.5, 4.5],
  akali: [4, 37, 7.5, 6, 6, 2, 6, 14, 2, 5],
}

describe('heroes follow the Fichas sheet', () => {
  it('has the 14 players', () => {
    expect([...heroes.keys()].sort()).toEqual(Object.keys(SHEET).sort())
  })

  it.each(Object.entries(SHEET))('%s has the level, XP and final attributes of the sheet', (id, expected) => {
    const { level, xp, stats } = heroes.get(id)
    const add = lower(stats.stats_add)
    const remove = lower(stats.stats_remove)
    const hero: Entity = {
      entityType: 'hero',
      attributes: lower(stats.stats_base),
      multipliers: lower(stats.multipliers),
      tempModifiers: Object.fromEntries(Object.keys(add).map(key => [key, add[key]! - remove[key]!])),
    }
    expect([level, xp, ...KEYS.map(key => getFinalAttribute(hero, key))]).toEqual(expected)
  })

  it.each([...heroes])('%s only references existing records', (id, hero) => {
    const abilities = [hero.abilities.legacy, ...filled(hero.abilities.active), ...filled(hero.abilities.passive), hero.abilities.myth].filter(Boolean)
    const missing = [
      ...abilities.filter(skill => !skills.has(skill)),
      ...[hero.classId].filter(value => !classes.has(value)),
      ...[hero.species1, hero.species2].filter(value => value && !species.has(value)),
      ...[hero.auraId].filter(value => value && !auras.has(value)),
      ...[hero.personalityId].filter(value => value && !personalities.has(value)),
      ...filled(hero.tendencies).filter(value => !tendencies.has(value)),
    ]
    expect(missing).toEqual([])
    expect(lower(hero.stats.multipliers)).toEqual(classes.get(hero.classId).multipliers)
  })

  it.each([...heroes].filter(([id]) => id !== 'ouruen'))('%s gets every added attribute from what is equipped', (id, hero) => {
    const worn: Stats = Object.fromEntries(KEYS.map(key => [key, 0]))
    for (const itemId of filled(hero.equipment)) {
      for (const [key, value] of Object.entries(items.get(itemId).stats as Stats)) worn[key]! += value
    }
    expect(worn).toEqual(lower(hero.stats.stats_add))
  })

  it('keeps the quantities of the inventory', () => {
    const list = toInventoryList(heroes.get('ravi').inventory, items)
    expect(list.find(item => item.id === 'arrows')).toMatchObject({ name: 'Flechas', quantity: 116 })
    expect(list.find(item => item.id === 'war_bow')?.quantity).toBe(1)
  })

  it('reads tendencies saved as slots, ids or names', () => {
    expect(toTendencyList({ 1: 'botany', 2: '' })).toEqual(['botany'])
    expect(toTendencyList(['Botânica', 'botany', 'Culinária', 'Magia'])).toEqual(['botany', 'cooking', 'Magia'])
    expect(toTendencyList(undefined)).toEqual([])
  })
})
