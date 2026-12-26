import type { Acontecimento } from '@coalizao/compartilhado/mensagens.ts'
import { describe, expect, it } from 'vitest'
import type { GameState } from './gameState.ts'
import { tellQuests, tellReveal, watchHeroes, type HeroMarks } from './highlights.ts'

function setup() {
  const told: Acontecimento[] = []
  const room = {
    quests: [] as unknown[],
    revealed: new Set<string>(),
    heroMarks: new Map() as HeroMarks,
    gameState: { entityMap: {} } as GameState,
    tellHighlight: (highlight: Acontecimento) => { told.push(highlight) },
  }
  return { room, titles: () => told.splice(0).map(({ titulo }) => titulo) }
}

describe('o que a mesa conta ao Discord', () => {
  it('conta só o que mudou no quadro de missões', () => {
    const { room, titles } = setup()
    const quest = { id: 1, title: 'Achar a ponte', status: 'active', objectives: [{ id: 'a', text: 'Falar com o barqueiro', completed: false }] }
    const update = (...quests: object[]) => { tellQuests(room as never, quests); room.quests = quests }
    update(quest)
    expect(titles()).toEqual(['Nova missão: Achar a ponte'])
    update({ ...quest, description: 'Mudou só o texto' })
    expect(titles()).toEqual([])
    update({ ...quest, objectives: [{ ...quest.objectives[0], completed: true }] })
    expect(titles()).toEqual(['Objetivo cumprido em Achar a ponte: Falar com o barqueiro'])
    update({ ...quest, status: 'completed' })
    expect(titles()).toEqual(['Missão concluída: Achar a ponte'])
  })

  it('revelar o mesmo documento de novo não repete o aviso', () => {
    const { room, titles } = setup()
    const letter = { type: 'handout_reveal' as const, data: { title: 'Carta', content: 'Venham.', image: 'data:image/png;base64,xx' } }
    tellReveal(room, letter)
    tellReveal(room, letter)
    expect(titles()).toEqual(['Documento revelado: Carta'])
  })

  it('avisa nível novo e herói caído, uma vez, e nada sobre inimigos', () => {
    const { room, titles } = setup()
    const place = (hero: object) => {
      room.gameState = { entityMap: { 1: { id: 'ana', tableId: 1, name: 'Ana', entityType: 'hero', hp: 5, maxHp: 10, level: 1, ...hero }, 2: { id: 'x', tableId: 2, name: 'Chefe', entityType: 'creature', hp: 0, level: 9 } } } as unknown as GameState
      watchHeroes(room)
    }
    place({})
    expect(titles()).toEqual([])
    place({ level: 2 })
    expect(titles()).toEqual(['Ana chegou ao nível 2'])
    place({ level: 2, hp: 0 })
    place({ level: 2, hp: 0 })
    expect(titles()).toEqual(['Ana caiu e está em Quase Morte'])
  })
})
