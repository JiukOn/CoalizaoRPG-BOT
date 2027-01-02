import { describe, expect, it } from 'vitest'
import { getNpcRole } from './npcRole.ts'

describe('getNpcRole', () => {
  it('mantém a função e ignora a relação com o grupo', () => {
    expect(['Comerciante', 'Guarda', 'Nobre'].map(getNpcRole)).toEqual(['Comerciante', 'Guarda', 'Nobre'])
    expect(['Aliado', 'Neutro', 'Hostil', '', undefined].map(getNpcRole)).toEqual(['', '', '', '', ''])
  })
})
