import { describe, expect, it } from 'vitest'
import { parseWhisper } from './chat.ts'

describe('sussurro do jogador', () => {
  const names = ['Mestre', 'Ana', 'Ana Lima', 'João']

  it('entende nome com espaço e com acento', () => {
    expect(parseWhisper('/w Ana Lima achei a chave', names)).toEqual({ target: 'Ana Lima', text: 'achei a chave' })
    expect(parseWhisper('/w joão corre', names)).toEqual({ target: 'João', text: 'corre' })
    expect(parseWhisper('/whisper Mestre posso?', names)).toEqual({ target: 'Mestre', text: 'posso?' })
  })

  it('aceita um nome que não está no mapa e recusa sussurro vazio', () => {
    expect(parseWhisper('/w Bia oi', names)).toEqual({ target: 'Bia', text: 'oi' })
    expect(parseWhisper('/w Ana', names)).toBeNull()
    expect(parseWhisper('oi', names)).toBeNull()
  })
})
