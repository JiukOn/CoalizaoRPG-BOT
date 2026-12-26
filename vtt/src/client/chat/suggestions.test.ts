import { expect, it } from 'vitest'
import { suggest, type ChatContext } from './suggestions.ts'

const catalog = { listas: ['Itens', 'Efeitos'], itens: ['Poção de Cura', 'Espada Longa', 'Espada Curta', 'Cura Rápida'], habilidades: ['Fúria'], efeitos: ['Queimadura'] }
const player: ChatContext = { isMaster: false, names: ['Mestre', 'Ana Luz'], catalog, tabs: ['Segredo'] }
const master: ChatContext = { ...player, isMaster: true, tabs: ['Ana Luz', 'Bruno'] }
const texts = (text: string, context = player) => suggest(text, context).options.map(option => option.text)

it('a barra abre os comandos, e as letras filtram', () => {
  expect(texts('oi')).toEqual([])
  expect(texts('/')).toContain('/oraculo ')
  expect(texts('/ora')).toEqual(['/oraculo '])
  expect(texts('/ajuda')).toEqual(['/help'])
  expect(texts('/ping')).toEqual([])
  expect(texts('/ping', master)).toEqual([])
  expect(texts('/', master)).not.toContain('/ping')
})

it('sem o bot, os comandos dele não aparecem', () => {
  const alone = { ...player, catalog: null }
  expect(texts('/', alone)).not.toContain('/oraculo ')
  expect(texts('/item ', alone)).toEqual([])
})

it('procura no catálogo sem acento, começo do nome primeiro', () => {
  expect(texts('/item cura')).toEqual(['/item Cura Rápida', '/item Poção de Cura'])
  expect(texts('/item ')[0]).toBe('/item todos ')
  expect(texts('/item todos espada l')).toEqual(['/item todos Espada Longa'])
  expect(texts('/item Espada Longa')).toEqual([])
  expect(texts('/oraculo todos ')).toEqual([])
})

it('só o Mestre vê nomes de fichas', () => {
  expect(texts('/ficha ')).toContain('/ficha atributos')
  expect(texts('/ficha ').join()).not.toContain('Segredo')
  expect(texts('/ficha b', master)).toEqual(['/ficha Bruno '])
  expect(texts('/ficha ana luz at', master)).toEqual(['/ficha Ana Luz atributos'])
})

it('completa sussurro e dados', () => {
  expect(texts('/w an')).toEqual(['/w Ana Luz '])
  expect(texts('/w Ana Luz oi')).toEqual([])
  expect(texts('/r 1d20+f')).toEqual(['/r 1d20+frc'])
  expect(texts('/r 1d20+f', master)).toEqual([])
})
