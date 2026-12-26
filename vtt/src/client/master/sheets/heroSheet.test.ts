import { mesmoValor, type Campos } from '@coalizao/compartilhado/ficha.ts'
import { BASE_HEROES } from '@data/heroes/index.ts'
import { BASE_ITEMS } from '@data/items/index.ts'
import { describe, expect, it } from 'vitest'
import type { Item } from '../../../rules/equipment.ts'
import { createBlankHero } from '../beings/blankHero.ts'
import { toHero } from '../database/seedRecords.ts'
import { applyToHero, readHero, type SheetHero } from './heroSheet.ts'

const ITEMS = new Map(BASE_ITEMS.map(item => [item.id, item as Item]))
const change = (hero: SheetHero, wanted: Campos) => {
  const now = readHero(hero, ITEMS)
  const changes = [...new Set([...Object.keys(now), ...Object.keys(wanted)])].map(campo => ({ campo, de: now[campo] ?? null, para: wanted[campo] ?? null }))
  const { changes: applied, refused } = applyToHero(hero, changes.filter(({ campo }) => campo in wanted || /^(item|habilidade)\./.test(campo)), ITEMS)
  return { hero: { ...hero, ...applied }, refused }
}

describe('ficha do herói no formato da planilha', () => {
  it.each(BASE_HEROES.map(hero => [hero.id, hero] as const))('copia %s inteiro para um herói em branco', (_id, record) => {
    const wanted = readHero(toHero(record), ITEMS)
    const { hero, refused } = change({ id: 1, ...createBlankHero(1) }, wanted)
    expect(refused).toEqual([])
    const copy = readHero(hero, ITEMS)
    expect(Object.keys(wanted).filter(field => !mesmoValor(field, copy[field] ?? null, wanted[field]!))).toEqual([])
    expect(Object.keys(copy).filter(field => !(field in wanted) && field !== 'idade')).toEqual([])
  })

  it('aceita item desconhecido pelo nome e recusa classe que não existe', () => {
    const { hero, refused } = change({ id: 1, ...createBlankHero(1) }, { classe: 'Cozinheira', aura: 'Aura do Caos', 'item.pedra da lua': 'Pedra da Lua (3)' })
    expect(refused).toEqual([])
    expect(hero.classId).toBeTruthy()
    expect(hero.aura).toBe('chaos')
    expect(hero.inventory).toMatchObject([{ name: 'Pedra da Lua', quantity: 3 }])
    expect(change(hero, { classe: 'Pirata' }).refused).toEqual([{ campo: 'classe', valor: 'Pirata' }])
  })

  it('não passa por cima do que o herói mudou enquanto a mensagem vinha', () => {
    const hero = { id: 1, ...createBlankHero(1), ouris: 50 }
    expect(applyToHero(hero, [{ campo: 'dinheiro', de: 10, para: 20 }], ITEMS).changes).toEqual({})
  })

  it('gasta primeiro o item comum e guarda o modificado', () => {
    const special = { id: 'x', name: 'Adaga', quantity: 1, modifications: ['fogo'] }
    const hero = { id: 1, ...createBlankHero(1), inventory: [special, { id: 'x', name: 'Adaga', quantity: 2 }] }
    expect(applyToHero(hero, [{ campo: 'item.adaga', de: 'Adaga (3)', para: 'Adaga' }], ITEMS).changes.inventory).toEqual([special])
  })
})
