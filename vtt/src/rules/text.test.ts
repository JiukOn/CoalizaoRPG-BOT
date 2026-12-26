import { describe, expect, it } from 'vitest'
import { getEntityInitial, getEntityName, getI18nText, readableId, simplify } from './text.ts'

describe('textos do acervo', () => {
  it('lê nomes simples e nomes com idiomas', () => {
    expect(getEntityName('Lobo Solitário')).toBe('Lobo Solitário')
    expect(getEntityName({ 'en-us': 'Crystal Dragon', 'pt-br': 'Dragão de Cristal' })).toBe('Dragão de Cristal')
    expect(getEntityName({ 'en-us': 'Crystal Dragon', 'pt-br': ' ' })).toBe('Crystal Dragon')
    expect(getI18nText(['Fogo', { pt: 'Água' }, null])).toBe('Fogo, Água')
  })

  it.each([null, undefined, '', {}])('dá um nome de reserva para %j', name => {
    expect(getEntityName(name)).toBe('Sem Nome')
    expect(getEntityInitial(name)).toBe('?')
  })

  it('usa a primeira letra como inicial', () => {
    expect(getEntityInitial({ pt: 'dragão' })).toBe('D')
    expect(getEntityName(12345)).toBe('12345')
  })

  it('simplifica para a busca e deixa o id legível', () => {
    expect(simplify('  Poção de Ânimo ')).toBe('pocao de animo')
    expect(readableId('bone_helmet')).toBe('Bone helmet')
  })
})
