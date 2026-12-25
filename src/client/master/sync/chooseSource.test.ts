import { describe, expect, it } from 'vitest'
import { chooseSource } from './chooseSource.ts'

const place = { server: 'a:5', synced: 'a:5', pending: false, fresh: false }

describe('de onde abrir a campanha', () => {
  it('leva a do navegador quando o servidor está vazio ou faltou enviar algo', () => {
    expect(chooseSource({ ...place, server: null, synced: null })).toBe('browser')
    expect(chooseSource({ ...place, pending: true })).toBe('browser')
  })

  it('abre a do servidor em um navegador novo ou atrasado', () => {
    expect(chooseSource({ ...place, synced: null, fresh: true })).toBe('server')
    expect(chooseSource({ ...place, synced: 'a:3' })).toBe('server')
    expect(chooseSource(place)).toBe('same')
  })

  it('pergunta quando os dois lados têm algo que o outro não tem', () => {
    expect(chooseSource({ ...place, synced: null })).toBe('ask')
    expect(chooseSource({ ...place, synced: 'a:3', pending: true })).toBe('ask')
  })
})
