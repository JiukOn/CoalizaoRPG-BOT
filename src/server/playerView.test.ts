import { describe, it, expect } from 'vitest'
import { getEntityKind, isSameRecord } from '../rules/entity.ts'
import { filterMovement, findEntityKey, ownsEntity, type GameState, type TableEntity } from './gameState.ts'
import { checkHeroPassword, findHero, listHeroes } from './heroes.ts'
import { applyPlayerDamage, resolvePlayerAttack } from './playerCombat.ts'
import { viewEntityChanges, viewGameState, viewMapState } from './playerView.ts'

const ravi: TableEntity = { id: 'ravi', tableId: 1.5, name: { 'pt-br': 'Ravi' }, classId: 'bard', hp: 20, password: '4321', attributes: { frc: 20 }, inventory: [{ id: 'x' }] }
const ana: TableEntity = { id: 'ana', tableId: 2.5, name: 'Ana', classId: 'monk', hp: 10, password: 'abc', attributes: { frc: 5 }, inventory: [{ id: 'y' }] }
const boss: TableEntity = { id: 'boss', tableId: 3.5, name: 'Chefe', entityType: 'creature', hp: 99, attributes: { frc: 30 }, mapX: 5 }
const makeState = (): GameState => ({ order: [ravi, boss], round: 2, currentIndex: 1, entityMap: { 1.5: ravi, 2.5: ana, 3.5: boss } })

describe('o que o jogador vê e pode fazer', () => {
  it('never exposes passwords and hides sheets the player does not own', () => {
    const view = viewGameState(makeState(), 'ravi')!
    expect(JSON.stringify(view)).not.toMatch(/4321|abc|password/)
    expect(view.entityMap['1.5']!.inventory).toEqual([{ id: 'x' }])
    expect(view.entityMap['1.5']!.name).toBe('Ravi')
    expect(view.entityMap['2.5']).toMatchObject({ name: 'Ana', hp: 10 })
    expect(view.entityMap['2.5']!.inventory).toBeUndefined()
    expect(view.entityMap['3.5']).toMatchObject({ name: 'Chefe', mapX: 5 })
    expect(view.entityMap['3.5']!.hp).toBeUndefined()
    expect(view.order[1]!.attributes).toBeUndefined()
  })

  it('hides enemy hp changes', () => {
    expect(viewEntityChanges({ ...boss, hp: 1 }, { hp: 1, mapX: 5 }, 'ravi')).toEqual({ mapX: 5 })
    expect(viewEntityChanges({ ...ana, hp: 1 }, { hp: 1, password: 'n' }, 'ravi')).toEqual({ hp: 1 })
  })

  it('only sends revealed markers', () => {
    expect(viewMapState({ markers: [{ id: 1 }, { id: 2, revealed: true }] })?.markers).toEqual([{ id: 2, revealed: true }])
  })

  it('matches ownership by character and entity kind', () => {
    expect(ownsEntity('ravi', ravi)).toBe(true)
    expect(ownsEntity('ravi', ana)).toBe(false)
    expect(ownsEntity(1, { id: 1, entityType: 'npc', classId: 'x' })).toBe(false)
    expect(ownsEntity(null, ravi)).toBe(false)
  })

  it('checks the password of the requested character', () => {
    const hero = findHero([ravi, ana], null, { characterId: 'ana', playerName: 'Ravi' })!
    expect(hero.id).toBe('ana')
    expect(checkHeroPassword(hero, '4321')).toBe(false)
    expect(checkHeroPassword(hero, 'abc')).toBe(true)
  })

  it('drops fields a player cannot edit', () => {
    expect(filterMovement({ mapX: 3, mapY: 'x', hp: 99, xp: 500, password: 'x' }, ravi)).toEqual({ mapX: 3 })
  })

  it('lists only heroes at the door while the roster has not arrived', () => {
    const gameState = makeState()
    gameState.entityMap[4.5] = { ...ravi, tableId: 4.5, level: 3 }
    expect(listHeroes([], gameState)).toMatchObject([{ id: 'ravi', level: 3, hasPassword: true }, { id: 'ana', hasPassword: true }])
    expect(JSON.stringify(listHeroes([ravi], null))).not.toContain('4321')
    expect(listHeroes([], null)).toEqual([])
  })

  it('finds entities by table id or record id', () => {
    expect(findEntityKey(makeState(), 3.5)).toBe('3.5')
    expect(findEntityKey(makeState(), 'boss')).toBe('3.5')
    expect(findEntityKey(makeState(), 'nada')).toBeNull()
  })

  it('resolves attacks on the server and applies damage', () => {
    const gameState = makeState()
    const result = resolvePlayerAttack({ gameState, characterId: 'ravi', playerName: 'Ravi' }, { targetId: '3.5', attackType: 'melee' })!
    expect(result.defender).toBe('Chefe')
    expect(result.damage).toBeGreaterThanOrEqual(0)
    if (!result.hit) expect(result.damage).toBe(0)
    expect(resolvePlayerAttack({ gameState, characterId: null, playerName: 'X' }, { targetId: '3.5', attackType: 'melee' })).toBeNull()
    expect(applyPlayerDamage({ gameState, characterId: 'ravi', playerName: 'Ravi' }, { targetId: 3.5, amount: 4 })?.changes).toEqual({ hp: 95 })
  })
})

describe('entityKind', () => {
  it('tells records with the same id apart', () => {
    const hero = { id: 1, classId: 'bard' }
    const npc = { id: 1, classId: 'bard', possibleBenefit: '' }
    const creature = { id: 1, diet: 'onivoro' }
    expect(getEntityKind(hero)).toBe('hero')
    expect(getEntityKind(npc)).toBe('npc')
    expect(getEntityKind(creature)).toBe('creature')
    expect(isSameRecord(hero, npc)).toBe(false)
  })
})
