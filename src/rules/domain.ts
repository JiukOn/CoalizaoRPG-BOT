import { getAttributeBonus } from './attributes.ts'
import type { Attribute } from './attributes.ts'
import { rollDice } from './dice.ts'
import type { Entity } from './entity.ts'
import { groupMovement } from './movement.ts'

export const TROOP_ROLES = [
  { id: 'combat', label: 'Combate direto', active: true },
  { id: 'defense', label: 'Defesa da base', active: true },
  { id: 'gathering', label: 'Coleta de recursos', active: true },
  { id: 'support', label: 'Suporte', active: true },
  { id: 'information', label: 'Informação', active: false },
] as const

export const TROOP_SIZES = [
  { id: 'small', label: 'Pequeno, até 1 m', rations: 0.5 },
  { id: 'medium', label: 'Médio, 1 a 3 m', rations: 1 },
  { id: 'large', label: 'Grande, 3 a 5 m', rations: 2 },
  { id: 'colossal', label: 'Colossal, acima de 5 m', rations: 5 },
] as const

export const COMMAND_COSTS = { mobilization: 3, information: 2, tribute: 2, order: 1, production: 3, celebration: 1 } as const

export type TroopRole = (typeof TROOP_ROLES)[number]['id']
export type TroopSize = (typeof TROOP_SIZES)[number]['id']
export type Command = keyof typeof COMMAND_COSTS

export interface DomainState {
  leaderId: string
  spent: number
  troops: number
  roles: Record<TroopRole, number>
  size: TroopSize
  rations: number
  ouris: number
  warDays: number
  atWar: boolean
  daysAway: number
  coup: boolean
  weakDays: number | null
  celebrated: boolean
  exiled: boolean
  effects: { name: string; days: number }[]
}

export interface DomainOutcome {
  state: DomainState
  message: string
}

type Leader = Entity | null | undefined

export const EMPTY_DOMAIN: DomainState = {
  leaderId: '',
  spent: 0,
  troops: 0,
  roles: { combat: 0, defense: 0, gathering: 0, support: 0, information: 0 },
  size: 'medium',
  rations: 0,
  ouris: 0,
  warDays: 1,
  atWar: false,
  daysAway: 0,
  coup: false,
  weakDays: null,
  celebrated: false,
  exiled: false,
  effects: [],
}

const COMBAT_SHARE = 0.6
const COUNCIL_SHARE = 0.05
const ACTIVE_EFFECTS = ['Medo', 'Confusão', 'Ansiedade', 'Depressivo', 'Afasia', 'Prosopagnosia', 'Impostor', 'Protagonista', 'TDAH', 'Maníaco', 'Hiperfoco']

const d20 = () => rollDice(1, 20)[0]!
const d4 = () => rollDice(1, 4)[0]!
const plural = (amount: number, one: string, many: string) => `${amount} ${amount === 1 ? one : many}`
const soldiers = (amount: number) => plural(amount, 'soldado', 'soldados')
const days = (amount: number) => plural(amount, 'dia', 'dias')

function leadership(leader: Leader) {
  const bonuses = [getAttributeBonus(leader, 'int'), getAttributeBonus(leader, 'crm')]
  return { best: Math.max(...bonuses), worst: Math.min(...bonuses), sum: bonuses[0]! + bonuses[1]! }
}

function rollWithFeast(state: DomainState) {
  return state.celebrated ? Math.max(...rollDice(2, 20)) : d20()
}

export function commandLimit(leader: Leader): number {
  return Math.max(0, leadership(leader).sum)
}

export function commandLeft(state: DomainState, leader: Leader): number {
  return state.exiled ? 0 : Math.max(0, commandLimit(leader) - state.spent)
}

export function assignedTroops(state: DomainState): number {
  return Object.values(state.roles).reduce((total, amount) => total + amount, 0)
}

export function freeTroops(state: DomainState): number {
  return state.troops - assignedTroops(state)
}

export function roleLimit(state: DomainState, role: TroopRole): number {
  const available = freeTroops(state) + state.roles[role]
  return role === 'combat' ? Math.min(available, Math.floor(state.troops * COMBAT_SHARE)) : available
}

export function councilTroops(state: DomainState): number {
  return Math.floor(state.troops * COUNCIL_SHARE)
}

export function dailyRations(state: DomainState): number {
  const active = TROOP_ROLES.filter(role => role.active).reduce((total, role) => total + state.roles[role.id], 0)
  return Math.ceil(active * TROOP_SIZES.find(size => size.id === state.size)!.rations)
}

export function rationsToStart(state: DomainState): number {
  return Math.ceil(dailyRations(state) * state.warDays / 2)
}

export function canStartWar(state: DomainState): boolean {
  return !state.atWar && dailyRations(state) > 0 && state.rations >= rationsToStart(state)
}

export function resizeTroops(state: DomainState, troops: number): DomainState {
  const roles = { ...state.roles }
  let excess = assignedTroops(state) - troops
  while (excess > 0) {
    const [role, amount] = (Object.entries(roles) as [TroopRole, number][]).sort((a, b) => b[1] - a[1])[0]!
    const removed = Math.min(amount, Math.ceil(excess / TROOP_ROLES.length))
    roles[role] = amount - removed
    excess -= removed
  }
  roles.combat = Math.min(roles.combat, Math.floor(troops * COMBAT_SHARE))
  return { ...state, troops, roles }
}

export function pay(state: DomainState, leader: Leader, command: Command): DomainState | null {
  const cost = COMMAND_COSTS[command]
  return commandLeft(state, leader) >= cost ? { ...state, spent: state.spent + cost } : null
}

export function restoreCommand(state: DomainState, leader: Leader, reason: 'rest' | 'heroic'): DomainOutcome {
  if (state.exiled) return { state, message: 'Sem um novo domínio, o líder não recupera Pontos de Comando.' }
  const limit = commandLimit(leader)
  const recovered = reason === 'rest' && state.daysAway > 0 ? Math.floor(limit / 2) : limit
  const spent = Math.max(0, state.spent - recovered)
  return { state: { ...state, spent }, message: `Pontos de Comando: ${limit - spent} de ${limit}.` }
}

export function mobilize(state: DomainState, distance: number, lowestDex: number, highestDex: number): DomainOutcome {
  const roll = d4()
  const { kilometers } = groupMovement(roll, [lowestDex, highestDex])
  return { state, message: `Mobilização de Guerra: 1d4 = ${roll}, ${kilometers} km por dia. A tropa chega em ${days(Math.max(1, Math.ceil(distance / kilometers)))}.` }
}

export function gatherInformation(state: DomainState, leader: Leader, attribute: Extract<Attribute, 'int' | 'pre'>, difficulty: number, dangerous: boolean): DomainOutcome {
  const sent = state.roles.information
  const roll = d20()
  const bonus = getAttributeBonus(leader, attribute) + Math.floor(sent / 10)
  const total = roll + bonus
  const parts = [`Rede de Informação, ${attribute.toUpperCase()}: ${roll} + ${bonus} = ${total} contra ${difficulty}. ${roll !== 1 && total >= difficulty ? 'A informação chegou.' : 'Voltaram sem a informação.'}`]
  let next: DomainState = { ...state, roles: { ...state.roles, information: 0 } }
  if (dangerous) {
    const risk = d20()
    const lost = risk < 12 ? Math.ceil(sent * d4() / 4) : 0
    next = { ...next, troops: next.troops - lost }
    parts.push(`Risco de vida: 1d20 = ${risk}, ${lost > 0 ? `${soldiers(lost)} de baixa.` : 'todos voltaram.'}`)
  }
  return { state: next, message: parts.join(' ') }
}

export function collectTribute(state: DomainState, attribute: 'ENR' | 'FRC'): DomainOutcome {
  const lost = Math.ceil(state.troops / 10)
  const gained = rollDice(2, 4).reduce((sum, value) => sum + value, 0)
  return {
    state: resizeTroops(state, state.troops - lost),
    message: `Tributo Energético: ${soldiers(lost)} de baixa, e o líder ganha 2d4 = ${gained} de ${attribute} temporária.`,
  }
}

export function keepOrder(state: DomainState, leader: Leader): DomainOutcome {
  const { best, worst } = leadership(leader)
  const roll = rollWithFeast(state)
  const passed = roll + best > 16 + worst
  return {
    state: { ...state, celebrated: false },
    message: `Manutenção de Ordem: ${roll} + ${best} contra ${16 + worst}. ${passed ? 'O domínio está estável.' : 'A ordem não se firmou.'}`,
  }
}

export function repairGoods(state: DomainState, workers: number): DomainOutcome {
  return { state, message: `Produção, manutenção: ${plural(Math.floor(workers / 2), 'item recupera', 'itens recuperam')} 1d4 = ${d4()} de DP, com o custo dos materiais.` }
}

export function extractResources(state: DomainState, leader: Leader, workers: number): DomainOutcome {
  const roll = d20()
  const bonus = getAttributeBonus(leader, 'int')
  const gained = Math.max(0, roll + bonus)
  const next = { ...state, ouris: state.ouris + gained }
  const result = `Produção, extração: ${roll} + ${bonus} = ${gained} Ouris ou recursos.`
  if (roll !== 1) return { state: next, message: result }
  const lost = Math.ceil(workers / 2)
  return {
    state: { ...resizeTroops(next, next.troops - lost), weakDays: Math.max(1, next.weakDays ?? 0) },
    message: `${result} Desastre: ${soldiers(lost)} de baixa e Fraqueza no domínio por 1 dia.`,
  }
}

export function feastCost(state: DomainState): number {
  return Math.ceil(state.troops / 10)
}

export function celebrate(state: DomainState): DomainOutcome {
  const cost = feastCost(state)
  return {
    state: { ...state, rations: state.rations - cost, celebrated: true },
    message: `Edito de Celebração: ${plural(cost, 'ração', 'rações')} no banquete. Todos ficam felizes por 24 horas, e o próximo teste de estabilidade ou ordem tem Vantagem.`,
  }
}

function feedTroops(state: DomainState, leader: Leader): DomainOutcome {
  const needed = dailyRations(state)
  const rations = Math.max(0, state.rations - needed)
  if (state.rations >= needed) return { state: { ...state, rations }, message: `Rações: ${needed} no dia, restam ${rations}.` }
  const roll = d20()
  const { best } = leadership(leader)
  const held = roll + best > 14
  return {
    state: { ...state, rations, weakDays: held ? state.weakDays : Math.max(1, state.weakDays ?? 0) },
    message: `Faltou comida. Integridade: ${roll} + ${best} contra 14. ${held ? 'A tropa aguenta.' : 'A tropa inteira fica com Fraqueza.'}`,
  }
}

function testStability(state: DomainState, leader: Leader): DomainOutcome {
  const daysAway = state.daysAway + 1
  const { best } = leadership(leader)
  const roll = rollWithFeast(state)
  const difficulty = (state.coup ? 14 : 12) + daysAway
  const passed = roll !== 1 && roll + best > difficulty
  const next = { ...state, daysAway, celebrated: false }
  const text = `${state.coup ? 'Golpe em curso' : 'Estabilidade'}, ${days(daysAway)} fora: ${roll} + ${best} contra ${difficulty}.`
  if (passed) return { state: { ...next, coup: false }, message: `${text} ${state.coup ? 'O líder retoma o poder.' : 'A ordem se mantém.'}` }
  if (state.coup) return { state: next, message: `${text} O golpe continua.` }
  if (roll === 1) return { state: { ...next, coup: true }, message: `${text} Desastre: golpe de Estado iminente. O líder precisa voltar.` }
  const effect = { name: ACTIVE_EFFECTS[(d20() - 1) % ACTIVE_EFFECTS.length]!, days: d4() }
  return { state: { ...next, effects: [...state.effects, effect] }, message: `${text} O domínio fica com ${effect.name} por ${days(effect.days)}.` }
}

export function passDay(state: DomainState, leader: Leader, isAway: boolean): DomainOutcome {
  const effects = state.effects.flatMap(effect => (effect.days > 1 ? [{ ...effect, days: effect.days - 1 }] : []))
  const weakDays = state.weakDays !== null && state.weakDays > 1 ? state.weakDays - 1 : null
  const outcomes: string[] = []
  let next: DomainState = { ...state, effects, weakDays, daysAway: isAway ? state.daysAway : 0 }
  if (state.atWar) {
    const fed = feedTroops(next, leader)
    next = fed.state
    outcomes.push(fed.message)
  }
  if (isAway) {
    const tested = testStability(next, leader)
    next = tested.state
    outcomes.push(tested.message)
  }
  return { state: next, message: outcomes.join(' ') || 'O dia passa em paz no domínio.' }
}

export function breakUnion(state: DomainState, leader: Leader, rivalBonus: number, rivalTroops: number): DomainOutcome {
  const { best } = leadership(leader)
  const roll = d20()
  const total = roll + best
  const text = `Dissidência: ${roll} + ${best} = ${total}`
  if (roll === 1) {
    return {
      state: { ...state, exiled: true },
      message: `${text}. Desastre: guerra civil. O líder é tido como traidor e fica sem Pontos de Comando até conquistar um novo domínio.`,
    }
  }
  const rivalTotal = d20() + rivalBonus
  if (total > rivalTotal) {
    const share = Math.floor(d20() / 2)
    const gained = Math.floor(rivalTroops * share / 100)
    return { state: resizeTroops(state, state.troops + gained), message: `${text} contra ${rivalTotal}. Separação limpa: leva ${share}% da tropa rival, ${soldiers(gained)}.` }
  }
  const lost = Math.ceil(state.troops / 2)
  return { state: resizeTroops(state, state.troops - lost), message: `${text} contra ${rivalTotal}. Cisão traumática: ${soldiers(lost)} não acompanham o líder.` }
}
