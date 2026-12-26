import { describe, expect, it } from 'vitest'
import { doorMessageSchema, hostMessageSchema, playerMessageSchema } from './messages.ts'

const accepts = (schema: typeof doorMessageSchema | typeof hostMessageSchema | typeof playerMessageSchema, message: object) => schema.safeParse(message).success

describe('mensagens da mesa', () => {
  it('na porta, só deixa entrar', () => {
    const join = { type: 'join', campaignCode: 'ABC123', playerName: 'Ana' }
    expect(accepts(doorMessageSchema, join)).toBe(true)
    expect(accepts(doorMessageSchema, { ...join, characterId: 7, characterPassword: 'x' })).toBe(true)
    expect(accepts(doorMessageSchema, { ...join, playerName: '  ' })).toBe(false)
    expect(accepts(doorMessageSchema, { type: 'game_state_update', data: { entityMap: {} } })).toBe(false)
    expect(accepts(doorMessageSchema, { type: 'player_action', data: { kind: 'roll', sides: 20 } })).toBe(false)
  })

  it('aceita o que o Mestre manda', () => {
    const messages = [
      { type: 'host_hello' },
      { type: 'entity_update', data: { id: 'ana', changes: { hp: 10 } } },
      { type: 'chat_message', data: { sender: 'Mestre', text: 'Olá' } },
      { type: 'map_ping', data: { x: 150, y: 300 } },
      { type: 'handout_reveal', data: { id: 'doc', title: 'Carta', content: '', image: null } },
      { type: 'award_xp', data: { amount: 250, reason: 'Golem' } },
      { type: 'quest_update', data: { quests: [{ id: 'q', title: 'Resgate', objectives: [] }] } },
      { type: 'roster_update', characters: [{ id: 1, name: 'Aurelio', password: '123' }] },
    ]
    expect(messages.filter(message => !accepts(hostMessageSchema, message))).toEqual([])
    expect(accepts(hostMessageSchema, { type: 'game_state_update' })).toBe(false)
    expect(accepts(hostMessageSchema, { type: 'entity_update', data: { changes: { hp: 10 } } })).toBe(false)
  })

  it('não deixa o jogador mandar o próprio resultado', () => {
    expect(accepts(playerMessageSchema, { type: 'dice_roll', data: { diceType: '1d20', result: 20 } })).toBe(false)
    expect(accepts(playerMessageSchema, { type: 'combat_event', data: { summary: 'x' } })).toBe(false)
    expect(accepts(playerMessageSchema, { type: 'player_action', data: { kind: 'roll', sides: 100 } })).toBe(false)
    expect(accepts(playerMessageSchema, { type: 'player_action', data: { kind: 'roll', sides: 20 } })).toBe(true)
  })

  it('recusa conversa vazia', () => {
    expect(accepts(playerMessageSchema, { type: 'chat_message', text: ' ' })).toBe(false)
    expect(accepts(playerMessageSchema, { type: 'chat_message', text: 'Plano', isWhisper: true, target: 'Ana' })).toBe(true)
  })
})
