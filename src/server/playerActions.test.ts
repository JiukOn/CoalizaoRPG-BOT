import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playerActionSchema } from '../protocol/playerActions.ts'
import type { ActionReport, PlayerActionInput } from '../protocol/playerActions.ts'
import type { Entity } from '../rules/entity.ts'
import { loadCatalog } from './catalog.ts'
import { runPlayerAction } from './playerActions.ts'
import type { GameState } from './playerSync.ts'

interface Message {
  type: string
  code?: string
  text: string
  data: ActionReport & Record<string, unknown>
}

const catalog = loadCatalog()
const ana = { playerName: 'Ana', playerId: 'p1', characterId: 'ana' }
const map = { gridConfig: { size: 50 } }

function setup(hero: object = {}, mapState: object = map) {
  const gameState: GameState = {
    entityMap: {
      1: {
        id: 'ana', tableId: 1, name: 'Ana', classId: 'monk', entityType: 'hero', hp: 5, maxHp: 10, enr: 3, maxEnr: 5, mapX: 0, mapY: 0,
        attributes: { vit: 10, dex: 12, frc: 14, pre: 12, int: 10, res: 10, crm: 10, enr: 5 }, tendencies: ['botany'], inventory: [], ...hero,
      },
      2: { id: 'boss', tableId: 2, name: 'Chefe', entityType: 'creature', hp: 50, mapX: 5000, mapY: 0 },
    },
  }
  const sent = { host: [] as Message[], others: [] as Message[], self: [] as Message[] }
  const sync = { sendEntityChanges: vi.fn() }
  const act = (action: PlayerActionInput, player: typeof ana | (Omit<typeof ana, 'characterId'> & { characterId: null }) = ana) => runPlayerAction({
    gameState,
    mapState: mapState as never,
    catalog,
    sync: sync as never,
    toHost: payload => sent.host.push(payload as Message),
    toPlayers: build => sent.others.push(build(ana) as Message),
    toPlayer: payload => sent.self.push(payload as Message),
  }, player, playerActionSchema.parse(action))
  return { act, sent, sync, hero: () => gameState.entityMap![1] as unknown as Entity & { inventory: { quantity: number }[] } }
}

const nextDice = (faces: number, ...values: number[]) => {
  const spy = vi.spyOn(Math, 'random')
  values.forEach(value => spy.mockReturnValueOnce((value - 0.5) / faces))
}

beforeEach(() => { vi.restoreAllMocks() })
afterEach(() => { vi.restoreAllMocks() })

describe('ações do jogador no servidor', () => {
  it('rola o dado e mostra o mesmo resultado para todos', () => {
    const { act, sent } = setup()
    nextDice(20, 17)
    act({ kind: 'roll', sides: 20, modifier: 3, label: 'Salto' })
    expect(sent.self[0]!.data.lines[0]!.roll).toMatchObject({ result: 20, raw: [17], modifier: 3 })
    expect(sent.host.find(({ type }) => type === 'dice_roll')!.data).toMatchObject({ playerName: 'Ana', result: 20 })
    expect(sent.others).toEqual(sent.host)
  })

  it('conta só o Mestre na rolagem secreta', () => {
    const { act, sent } = setup()
    nextDice(20, 13)
    act({ kind: 'roll', sides: 20, secret: true })
    expect(sent.host[0]!).toMatchObject({ isWhisper: true, text: expect.stringContaining('13') })
    expect(sent.others).toEqual([])
    expect(JSON.stringify(sent.self)).not.toContain('13')
  })

  it('só dá vantagem por uma tendência que o herói tem', () => {
    const { act, sent } = setup()
    act({ kind: 'attribute', attribute: 'int', tendency: 'botany' })
    act({ kind: 'attribute', attribute: 'int', tendency: 'cooking' })
    expect(sent.self.map(({ data }) => data.lines[0]!.roll!.raw.length)).toEqual([2, 1])
  })

  it('aplica o descanso na ficha e avisa o Mestre', () => {
    const { act, sent, sync, hero } = setup()
    nextDice(20, 20)
    act({ kind: 'rest' })
    expect(hero()).toMatchObject({ hp: 10, enr: 5 })
    expect(sent.host[0]!).toMatchObject({ type: 'token_move', data: { id: 1, changes: { hp: 10, enr: 5 } } })
    expect(sent.self[0]!.data.rest).toMatchObject({ d20: 20, hp: 10 })
    expect(sync.sendEntityChanges).toHaveBeenCalledOnce()
  })

  it('gasta a flecha e recusa o alvo fora do alcance', () => {
    const bow = catalog.items.find(item => item.type === 'Arma' && !item.damage && Number.parseFloat(String(item.range)) > 0)!
    const { act, sent, hero } = setup({ equipment: { 'Right Hand': bow.id }, inventory: [{ id: 'arrows', name: 'Flechas', quantity: 2 }] })
    act({ kind: 'attack', attackType: 'ranged', targetId: 2 })
    expect(sent.self[0]!).toMatchObject({ type: 'error', code: 'action_refused' })
    expect(hero().inventory[0]!.quantity).toBe(2)
    act({ kind: 'attack', attackType: 'ranged' })
    expect(hero().inventory[0]!.quantity).toBe(1)
  })

  it('desgasta a arma quando o dado cai em 1', () => {
    const weapon = catalog.items.find(item => item.type === 'Arma' && item.damage && Number(item.dpMax) > 4)!
    const { act, hero } = setup({ equipment: { 'Right Hand': weapon.id } })
    nextDice(20, 1)
    act({ kind: 'attack', attackType: 'melee' })
    const worn = Object.values(hero().equipment ?? {}) as { dp?: number }[]
    expect(worn.some(item => Number(item?.dp) < Number(weapon.dpMax))).toBe(true)
  })

  it('não revela o nome de um alvo escondido na névoa', () => {
    const { act, sent } = setup({}, { ...map, fogEnabled: true, revealedCells: [] })
    act({ kind: 'attack', attackType: 'melee', targetId: 2 })
    expect(JSON.stringify(sent)).not.toContain('Chefe')
  })

  it.each([
    [{ kind: 'attack', attackType: 'melee' }, 'action_refused'],
    [{ kind: 'stealth', id: 'environment' }, 'action_refused'],
    [{ kind: 'roll', sides: 20 }, undefined],
  ] as [PlayerActionInput, string | undefined][])('com o herói inconsciente, %j', (action, code) => {
    const { act, sent } = setup({ effects: [{ id: 'unconscious', name: 'Inconsciente' }] })
    act(action)
    expect(sent.self[0]!.code).toBe(code)
  })

  it('sem herói na mesa, ainda rola dados soltos', () => {
    const { act, sent } = setup()
    const guest = { ...ana, characterId: null }
    act({ kind: 'roll', sides: 4 }, guest)
    act({ kind: 'rest' }, guest)
    expect(sent.self.map(({ type }) => type)).toEqual(['action_result', 'error'])
  })
})
