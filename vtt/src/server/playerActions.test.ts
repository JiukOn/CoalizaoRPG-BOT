import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playerActionSchema } from '../protocol/playerActions.ts'
import type { ActionReport, PlayerActionInput } from '../protocol/playerActions.ts'
import type { Entity } from '../rules/entity.ts'
import { loadCatalog } from './catalog.ts'
import { runPlayerAction } from './playerActions.ts'
import type { GameState } from './gameState.ts'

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
  const sent = { host: [] as Message[], others: [] as Message[], self: [] as Message[], rolls: [] as string[], highlights: [] as string[] }
  const sync = { sendEntityChanges: vi.fn() }
  const act = (action: PlayerActionInput, player: typeof ana | (Omit<typeof ana, 'characterId'> & { characterId: null }) = ana) => runPlayerAction({
    gameState,
    mapState: mapState as never,
    catalog,
    sync: sync as never,
    toHost: payload => sent.host.push(payload as Message),
    tellRoll: (_who, text) => sent.rolls.push(text),
    tellHighlight: ({ titulo }) => sent.highlights.push(titulo),
    toPlayers: payload => sent.others.push(payload as Message),
    send: (_player, payload) => sent.self.push(payload as Message),
  }, player, playerActionSchema.parse(action))
  return { gameState, act, sent, sync, hero: () => gameState.entityMap[1] as unknown as Entity & { inventory: { quantity: number }[] } }
}

const nextDice = (faces: number, ...values: number[]) => {
  const spy = vi.spyOn(Math, 'random')
  values.forEach(value => spy.mockReturnValueOnce((value - 0.5) / faces))
}

beforeEach(() => { vi.restoreAllMocks() })
afterEach(() => { vi.restoreAllMocks() })

describe('ações do jogador no servidor', () => {
  it('conta um 20 no d20, menos o que foi rolado em segredo', () => {
    const { act, sent } = setup()
    nextDice(20, 20, 20, 19)
    act({ kind: 'roll', sides: 20, label: 'Escondido', secret: true })
    expect(sent.highlights).toEqual([])
    act({ kind: 'roll', sides: 20, label: 'Salto' })
    act({ kind: 'roll', sides: 20, label: 'Salto' })
    expect(sent.highlights).toEqual(['Ana tirou 20 no d20'])
  })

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

describe('mudanças da ficha no servidor', () => {
  it('mantém a vida entre zero e o máximo', () => {
    const { act, hero } = setup()
    act({ kind: 'vitals', field: 'hp', delta: 100 })
    expect(hero().hp).toBe(10)
    act({ kind: 'vitals', field: 'hp', delta: -100 })
    expect(hero().hp).toBe(0)
  })

  it.each([
    [{ xp: 5, level: 1 }, { frc: 3 }],
    [{ xp: 30, level: 1 }, { frc: 9 }],
  ])('recusa subir de nível com %j e %j', (stats, increases) => {
    const { act, sent, hero } = setup(stats)
    act({ kind: 'levelUp', increases })
    expect(sent.self[0]!.code).toBe('action_refused')
    expect(hero().level).toBe(1)
  })

  it('sobe de nível com o XP e os pontos certos', () => {
    const { act, hero } = setup({ xp: 30, level: 1 })
    act({ kind: 'levelUp', increases: { frc: 2, dex: 1 } })
    expect(hero()).toMatchObject({ level: 2, xp: 10, attributes: { frc: 16, dex: 13 } })
  })

  it('cobra o preço do mercador e devolve metade na venda', () => {
    const goods = [...catalog.goods.values()][0]! as { id: string; cost: number }
    const { act, sent, hero } = setup({ money: goods.cost })
    act({ kind: 'buy', itemId: goods.id })
    expect(hero()).toMatchObject({ money: 0, inventory: [{ id: goods.id }] })
    act({ kind: 'buy', itemId: goods.id })
    expect(sent.self.at(-1)!.code).toBe('action_refused')
    act({ kind: 'sell', index: 0, itemId: goods.id })
    expect(hero()).toMatchObject({ money: Math.max(1, Math.floor(goods.cost / 2)), inventory: [] })
  })

  it('recusa mexer em um item que mudou de lugar na mochila', () => {
    const { act, sent, hero } = setup({ inventory: [{ id: 'a', name: 'A', quantity: 1 }] })
    act({ kind: 'dropItem', index: 0, itemId: 'b' })
    expect(sent.self[0]!.code).toBe('action_refused')
    act({ kind: 'setQuantity', index: 0, itemId: 'a', quantity: 4 })
    expect(hero().inventory[0]!.quantity).toBe(4)
    expect(sent.others).toEqual([])
    expect(sent.host.some(({ text }) => text?.includes('de 1 para 4'))).toBe(true)
  })

  it('só usa habilidade que está na ficha e gasta a energia dela', () => {
    const { act, sent, hero } = setup({ abilities: { active: { 1: 'energy_blade' } } })
    act({ kind: 'skill', skillId: 'seismic_shockwave' })
    expect(sent.self[0]!.code).toBe('action_refused')
    act({ kind: 'skill', skillId: 'energy_blade' })
    expect(hero()).toMatchObject({ enr: 2, effects: [{ id: 'energy_blade' }] })
  })

  it('só aceita a frase de efeito em combate e no turno do herói', () => {
    const { act, sent, hero, gameState } = setup({ catchphrase: { 'pt-br': 'Vamos!', attribute_id: 'frc', value: 1 } })
    act({ kind: 'catchphrase' })
    expect(sent.self.at(-1)!.code).toBe('action_refused')
    gameState.order = [{ id: 1 }, { id: 2 }]
    act({ kind: 'catchphrase' })
    expect(sent.self.at(-1)!.code).toBe('action_refused')
    gameState.order = [{ id: 2 }, { id: 1 }]
    gameState.isFighting = true
    gameState.currentIndex = 0
    act({ kind: 'catchphrase' })
    expect(sent.self.at(-1)!.code).toBe('action_refused')
    gameState.currentIndex = 1
    act({ kind: 'catchphrase' })
    expect(hero().effects).toMatchObject([{ id: 'catchphrase', turnsRemaining: 2 }])
  })

  it('deixa usar fora de combate o item que só funciona fora de combate', () => {
    const { act, sent, hero, gameState } = setup({ inventory: [{ id: 'bati_fruit', name: 'Fruta Bati', type: 'consumable', quantity: 2 }] })
    gameState.order = [{ id: 1 }, { id: 2 }]
    gameState.isFighting = true
    act({ kind: 'item', itemId: 'bati_fruit' })
    expect(sent.self.at(-1)!.code).toBe('action_refused')
    gameState.isFighting = false
    act({ kind: 'item', itemId: 'bati_fruit' })
    expect(hero().inventory[0]!.quantity).toBe(1)
  })

  it('veste, guarda e modifica a arma', () => {
    const weapon = catalog.items.find(item => item.type === 'Arma' && item.damage)!
    const { act, sent, hero } = setup({ ouris: 150, inventory: [{ id: weapon.id, name: 'Arma', damage: weapon.damage, type: 'weapon', quantity: 1 }] })
    act({ kind: 'equip', index: 0, itemId: weapon.id! })
    act({ kind: 'modifyWeapon', modificationId: 'sharpened' })
    expect(hero()).toMatchObject({ inventory: [], weaponModifications: ['sharpened'], money: 50 })
    act({ kind: 'modifyWeapon', modificationId: 'heavy' })
    expect(sent.self.at(-1)!.code).toBe('action_refused')
    act({ kind: 'unequip', slot: 'Right Hand' })
    expect(hero()).toMatchObject({ weaponDamage: '', inventory: [{ id: weapon.id }] })
  })
})
