import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TableBeing } from '../table/being.ts'
import { endBattle, joinBattle, keepPresent, NO_BATTLE, passTurn, startBattle } from './battle.ts'

const being = (tableId: number, changes: Partial<TableBeing> = {}): TableBeing => ({
  tableId,
  name: `Herói ${tableId}`,
  entityType: 'hero',
  hp: 10,
  maxHp: 10,
  attributes: { vit: 10, dex: 0, crm: 10, frc: 10, int: 10, res: 10, pre: 10, enr: 10 },
  ...changes,
})
const table = [being(1), being(2), being(3)]

const rollFaces = (...faces: number[]) => {
  const random = vi.spyOn(Math, 'random')
  for (const face of faces) random.mockReturnValueOnce((face - 1) / 20)
}
const ids = ({ order }: { order: { id: number }[] }) => order.map(({ id }) => id)

describe('iniciativa', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('ordena pelo dado e avança a rodada quando todos agem', () => {
    rollFaces(5, 18, 11)
    const { battle, messages } = startBattle(table)
    expect(ids(battle)).toEqual([2, 3, 1])
    expect(messages[0]).toBe('Rodada 1')
    const second = passTurn(battle, table)
    expect(second.battle).toMatchObject({ round: 1, currentIndex: 1 })
    const again = passTurn(passTurn(second.battle, table).battle, table)
    expect(again.battle).toMatchObject({ round: 2, currentIndex: 0 })
    expect(again.messages).toContain('Rodada 2')
  })

  it('desempata pelo bônus de Destreza e depois pelo nome', () => {
    rollFaces(10, 10, 8)
    const agile = being(3, { attributes: { ...table[2]!.attributes, dex: 10 } })
    expect(ids(startBattle([table[1]!, table[0]!, agile]).battle)).toEqual([3, 1, 2])
  })

  it('encerra o turno de um e abre o do outro', () => {
    rollFaces(18, 5)
    const bleeding = { id: 'bleeding', name: 'Sangramento', turnsRemaining: 1 }
    const pair = [being(1, { effects: [bleeding] }), being(2, { effects: [{ ...bleeding, turnsRemaining: 3 }] })]
    const { battle } = startBattle(pair)
    const { updates } = passTurn(battle, pair)
    expect(updates).toEqual([
      { id: 1, changes: { effects: [] } },
      { id: 2, changes: expect.objectContaining({ hp: 9 }) },
    ])
  })

  it('conta o turno de quem está em Quase Morte', () => {
    rollFaces(18, 5)
    const pair = [being(1, { hp: 0 }), being(2)]
    const { battle } = startBattle(pair)
    const { updates, messages } = passTurn(battle, pair)
    expect(updates[0]).toMatchObject({ id: 1, changes: { nearDeath: { turns: 1 } } })
    expect(messages).toContain('Herói 1: Quase Morte, turno 1 de 2.')
  })

  it('põe quem chega depois no lugar certo sem mudar de quem é a vez', () => {
    rollFaces(5, 11)
    const { battle } = startBattle(table.slice(0, 2))
    rollFaces(18)
    const joined = joinBattle(battle, [table[2]!]).battle
    expect(ids(joined)).toEqual([3, 2, 1])
    expect(joined.currentIndex).toBe(1)
  })

  it('tira da ordem quem saiu da mesa', () => {
    rollFaces(18, 11, 5)
    const { battle } = startBattle(table)
    const last = { ...battle, currentIndex: 2 }
    expect(keepPresent(last, table)).toBe(last)
    expect(keepPresent(last, [table[1]!, table[2]!])).toMatchObject({ currentIndex: 1, round: 1 })
    expect(keepPresent(last, table.slice(0, 2))).toMatchObject({ currentIndex: 0, round: 2 })
    expect(keepPresent(last, [])).toEqual(NO_BATTLE)
  })

  it('limpa o bloqueio de turno ao encerrar', () => {
    const { battle, updates } = endBattle([being(1, { turnBlock: { action: true, movement: true, reason: 'Medo' } }), being(2)])
    expect(battle.order).toEqual([])
    expect(updates).toEqual([{ id: 1, changes: { turnBlock: null, abilityUses: expect.anything() } }])
  })
})
