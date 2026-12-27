import { getEntityName } from '../../../rules/text.ts'
import { finishCooldowns } from '../../../rules/abilityUses.ts'
import { getFinalAttribute } from '../../../rules/attributes.ts'
import { byInitiative, rollInitiative } from '../../../rules/combat.ts'
import { endTurn, startTurn } from '../../../rules/effectTurns.ts'
import { getNearDeath, passNearDeathTurn } from '../../../rules/nearDeath.ts'
import { passStealthTurn } from '../../../rules/stealth.ts'
import type { TableBeing } from '../table/being.ts'

export interface BattleEntry {
  id: number
  name: string
  initiativeRoll: number
  initiativeBonus: number
  initiativeTotal: number
}

export interface Battle {
  order: BattleEntry[]
  round: number
  currentIndex: number
}

export interface BattleStep {
  battle: Battle
  updates: { id: number, changes: Partial<TableBeing> }[]
  messages: string[]
}

export const NO_BATTLE: Battle = { order: [], round: 1, currentIndex: 0 }

function rollFor(beings: TableBeing[]) {
  const rolled = rollInitiative(beings.map(being => ({ id: being.tableId, name: getEntityName(being.name), dex: getFinalAttribute(being, 'dex') })))
  return {
    order: rolled.map(({ id, name, initiativeRoll, initiativeBonus, initiativeTotal }) => ({ id, name, initiativeRoll, initiativeBonus, initiativeTotal })),
    messages: rolled.map(({ name, initiativeTotal, initiativeRoll, initiativeBonus, classification }) => (
      `${name}: iniciativa ${initiativeTotal} (${initiativeRoll}${initiativeBonus < 0 ? '' : '+'}${initiativeBonus} de DEX), ${classification.label}`
    )),
  }
}

function open(being: TableBeing | undefined): Omit<BattleStep, 'battle'> {
  if (!being) return { updates: [], messages: [] }
  const { changes, messages } = startTurn(being)
  const stealth = passStealthTurn(being)
  const all = { ...changes, ...(stealth ? { stealth } : {}) } as Partial<TableBeing>
  const notes = stealth?.needsRetest ? [...messages, 'precisa refazer o teste de furtividade.'] : messages
  return {
    updates: Object.keys(all).length > 0 ? [{ id: being.tableId, changes: all }] : [],
    messages: notes.map(note => `${getEntityName(being.name)}: ${note}`),
  }
}

function describeNearDeath(name: string, { turns, limit, atLimit, canExtend }: NonNullable<ReturnType<typeof getNearDeath>>): string[] {
  const count = `${name}: Quase Morte, turno ${turns} de ${limit}.`
  if (!atLimit) return [count]
  return [count, canExtend
    ? `${name} chegou ao limite e pode morrer. A decisão é do Mestre.`
    : `${name} chegou ao limite absoluto. Só uma habilidade ou algo assim salva.`]
}

function close(being: TableBeing): { changes: Partial<TableBeing>, messages: string[] } {
  const name = getEntityName(being.name)
  const nearDeath = passNearDeathTurn(being)
  const state = nearDeath && getNearDeath({ ...being, nearDeath })
  const ended = endTurn(being)
  return {
    changes: { ...(nearDeath ? { nearDeath } : {}), ...ended.changes } as Partial<TableBeing>,
    messages: [...(state ? describeNearDeath(name, state) : []), ...ended.messages.map(message => `${name}: ${message}`)],
  }
}

export function startBattle(beings: TableBeing[]): BattleStep {
  const { order, messages } = rollFor(beings)
  const opening = open(beings.find(({ tableId }) => tableId === order[0]?.id))
  return {
    battle: { order, round: 1, currentIndex: 0 },
    updates: opening.updates,
    messages: ['Rodada 1', ...messages, ...opening.messages],
  }
}

export function passTurn({ order, round, currentIndex }: Battle, beings: TableBeing[]): BattleStep {
  const next = (currentIndex + 1) % order.length
  const nextRound = next === 0 ? round + 1 : round
  const find = (index: number) => beings.find(({ tableId }) => tableId === order[index]?.id)
  const [current, following] = [find(currentIndex), find(next)]
  const closing = current ? close(current) : { changes: {}, messages: [] }
  const opening = open(following === current && following ? { ...following, ...closing.changes } : following)
  return {
    battle: { order, round: nextRound, currentIndex: next },
    updates: [
      ...(current && Object.keys(closing.changes).length > 0 ? [{ id: current.tableId, changes: closing.changes }] : []),
      ...opening.updates,
    ],
    messages: [
      ...closing.messages,
      ...(next === 0 ? [`Rodada ${nextRound}`] : []),
      `Turno de ${order[next]?.name}`,
      ...opening.messages,
    ],
  }
}

export function endBattle(beings: TableBeing[]): BattleStep {
  return {
    battle: NO_BATTLE,
    updates: beings
      .filter(({ turnBlock, abilityUses }) => turnBlock || abilityUses)
      .map(being => ({ id: being.tableId, changes: { turnBlock: null, abilityUses: finishCooldowns(being) } })),
    messages: ['Iniciativa encerrada.'],
  }
}

export function joinBattle(battle: Battle, newcomers: TableBeing[]): BattleStep {
  const { order: rolled, messages } = rollFor(newcomers)
  const currentId = battle.order[battle.currentIndex]?.id
  const order = [...battle.order, ...rolled].sort(byInitiative)
  return {
    battle: { ...battle, order, currentIndex: Math.max(0, order.findIndex(({ id }) => id === currentId)) },
    updates: [],
    messages,
  }
}

export function leaveBattle(battle: Battle, id: number, beings: TableBeing[]): BattleStep {
  const name = battle.order.find(entry => entry.id === id)?.name
  return {
    battle: keepPresent(battle, beings.filter(({ tableId }) => tableId !== id)),
    updates: [],
    messages: name ? [`${name} saiu da iniciativa.`] : [],
  }
}

export function keepPresent(battle: Battle, beings: TableBeing[]): Battle {
  const isPresent = ({ id }: BattleEntry) => beings.some(({ tableId }) => tableId === id)
  const order = battle.order.filter(isPresent)
  if (order.length === battle.order.length) return battle
  if (order.length === 0) return NO_BATTLE
  const index = battle.order.slice(0, battle.currentIndex).filter(isPresent).length
  return index < order.length ? { ...battle, order, currentIndex: index } : { order, currentIndex: 0, round: battle.round + 1 }
}
