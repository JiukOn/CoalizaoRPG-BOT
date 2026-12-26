import { describe, expect, it } from 'vitest'
import { refreshHeroes, toRosterEntry } from './roster.ts'

describe('heróis da mesa', () => {
  it('atualiza a ficha sem tirar o herói do lugar', () => {
    const seated = [
      { tableId: 1, id: 7, entityType: 'hero', name: 'Kalina', level: 1, mapX: 40, mapY: 80 },
      { tableId: 2, id: 7, entityType: 'npc', name: 'Aladin', level: 1 },
    ]
    const [kalina, aladin] = refreshHeroes(seated, [{ tableId: 9, id: 7, entityType: 'hero', name: 'Kalina', level: 3, mapX: 0, mapY: 0 }])
    expect(kalina).toMatchObject({ tableId: 1, level: 3, mapX: 40, mapY: 80 })
    expect(aladin).toBe(seated[1])
  })

  it('conta ao servidor quem tem senha', () => {
    expect(toRosterEntry({ tableId: 1, id: 7, name: { 'pt-br': 'Kalina' }, surname: 'Vell', password: ' ' })).toMatchObject({ name: 'Kalina Vell', level: 1, hasPassword: false })
    expect(toRosterEntry({ tableId: 1, id: 7, name: 'Kalina', password: '123' })).toMatchObject({ hasPassword: true, password: '123' })
  })
})
