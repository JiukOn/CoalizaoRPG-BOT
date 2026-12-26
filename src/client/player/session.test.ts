import { describe, expect, it } from 'vitest'
import { changeTable, findMyHero, openTable } from './session.ts'

const hero = { id: 'ana', tableId: 1, name: 'Ana', surname: 'Lima', hp: 10 }
const table = openTable({ gameState: { order: [{ id: 1, name: 'Ana' }], round: 2, entityMap: { 1: hero } }, quests: [] })

describe('mesa vista pelo jogador', () => {
  it('muda só o campo que o servidor mandou', () => {
    const next = changeTable(table, { type: 'entity_update', data: { id: 1, changes: { hp: 4 } } })
    expect(next.entityMap[1]).toEqual({ ...hero, hp: 4 })
    expect(changeTable(next, { type: 'turn_change', data: { currentIndex: 0, round: 3 } })).toMatchObject({ round: 3, order: table.order })
  })

  it('ignora pedaço de mapa antes de o mapa chegar', () => {
    const patch = { type: 'map_patch' as const, data: { fields: { fogEnabled: true }, revealed: ['1,1'], hidden: [] } }
    expect(changeTable(table, patch).mapData).toBeNull()
    const withMap = changeTable(table, { type: 'map_update', data: { gridConfig: { size: 50 } } })
    expect(changeTable(withMap, patch).mapData).toEqual({ gridConfig: { size: 50 }, fogEnabled: true, revealedCells: ['1,1'] })
  })

  it('volta ao estado do servidor quando reconecta, sem perder o clima', () => {
    const rainy = changeTable(table, { type: 'weather_change', weather: 'rain' })
    expect(changeTable(rainy, { type: 'resync', snapshot: {} })).toEqual({ ...openTable({}), weather: 'rain' })
  })

  it('acha o herói pela ficha e, sem ela, pelo nome completo', () => {
    const twin = { id: 'outra', tableId: 2, name: 'Ana' }
    const entities = { 2: twin, 1: hero }
    expect(findMyHero(entities, { characterId: 'ana', playerId: 'x', playerName: 'Ana' })).toBe(hero)
    expect(findMyHero(entities, { characterId: null, playerId: 'x', playerName: 'ana lima' })).toBe(hero)
    expect(findMyHero({}, { characterId: null, playerId: 'x', playerName: 'Ana' })).toBeNull()
  })
})
