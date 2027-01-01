import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ID_ALIASES } from '../client/master/database/idAliases.ts'
import { getItemGroup } from '../rules/items.ts'

const root = fileURLToPath(new URL('../../database/infodata', import.meta.url))
const load = (folder: string) => readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
  .filter(file => file.endsWith('.json'))
  .map(file => ({ file, data: JSON.parse(readFileSync(join(root, folder, file), 'utf8')) }))

const items = load('items')
const byId = new Map(items.map(({ data }) => [data.id, data]))
const modifications = new Set(load('modifications').map(({ data }) => data.id))

describe('items catalog', () => {
  it('has one record per id and per name', () => {
    const names = items.map(({ data }) => data.name['pt-br'].toLowerCase())
    expect(byId.size).toBe(items.length)
    expect(new Set(names).size).toBe(names.length)
  })

  it.each(items)('$file is complete in both languages', ({ file, data }) => {
    expect(file).toBe(join(data.category, `${data.id}.json`))
    for (const text of [data.name, data.description]) {
      expect(text['pt-br']).toBeTruthy()
      expect(text['en-us']).toBeTruthy()
    }
    expect(data.modifications.every((id: string) => modifications.has(id))).toBe(true)
  })

  it('has every item used by the heroes', () => {
    const missing = load('heroes').flatMap(({ data }) =>
      [data.equipment, data.equipament_id, data.inventory, data.inventory_id]
        .flatMap(slots => Object.values(slots || {}))
        .map(entry => (entry as { id?: string } | null)?.id || entry)
        .filter(id => id && !byId.has(id)))
    expect(missing).toEqual([])
  })

  it('has every item linked to a myth ability', () => {
    const linked = load('skills').map(({ data }) => data.myth?.item_id).filter(Boolean)
    expect(linked.length).toBeGreaterThan(0)
    expect(linked.filter(id => !byId.has(id))).toEqual([])
  })

  it('points every alias to an existing item', () => {
    for (const [alias, id] of Object.entries(ID_ALIASES.items)) {
      expect(byId.has(id)).toBe(true)
      expect(byId.has(alias)).toBe(false)
    }
  })

  it.each([
    ['dagger_de_steel', { damage: '1d4 - 1', dpMax: 15, stats: { pre: 1 }, modifications: ['sharpened'] }],
    ['war_bow', { range: '16m', dpMax: 18, stats: { pre: 3 }, modifications: ['perceptive'] }],
    ['escudo_do_void', { damage: '', defense: '1d4 + 2', stats: { dex: -2, frc: 2 } }],
    ['chestplate_de_iron', { dpMax: 8, stats: {}, modifications: ['armored'] }],
  ])('%s follows the Itens file', (id, expected) => {
    expect(byId.get(id)).toMatchObject(expected)
  })

  it('groups types for the catalog tabs', () => {
    expect(getItemGroup({ type: 'Vestimenta - Pé' })).toBe('vestimenta')
    expect(getItemGroup({ type: 'Item Mágico' })).toBe('magico')
    expect(getItemGroup({ type: 'Item Diverso' })).toBe('diverso')
  })
})
