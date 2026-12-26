import { sendAttack, sendDice } from './serverLog.ts'

export interface DiceEntry {
  kind: 'dice'
  at: number
  who: string
  sides: number
  value: number
}

export interface AttackEntry {
  kind: 'attack'
  at: number
  who: string
  target: string
  round: number
  damage: number
  critical: boolean
}

export type LogEntry = DiceEntry | AttackEntry

export interface Summary {
  damage: number
  attacks: number
  hits: number
  criticals: number
  rolls: number
  average: number | null
  strongest: { who: string, damage: number }[]
}

interface DiceRoll {
  author?: string
  diceType?: string
  raw?: unknown
  result?: number
}

interface Attack {
  attacker?: string
  target?: string
  round?: number
  attackType?: string
  attackRoll?: number | null
  hit?: boolean
  damage?: number
  details?: string
}

const KEY = 'vtt_table_log'
const LIMIT = 1500

export const TABLE_LOG_EVENT = 'vtt:table_log'

export function readTableLog(): LogEntry[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? stored : []
  } catch {
    return []
  }
}

function append(entries: LogEntry[]) {
  if (entries.length === 0) return
  try {
    localStorage.setItem(KEY, JSON.stringify([...readTableLog(), ...entries].slice(-LIMIT)))
    window.dispatchEvent(new CustomEvent(TABLE_LOG_EVENT))
  } catch (error) {
    console.error('Não foi possível guardar o registro da mesa:', error)
  }
}

export function toDiceEntries(roll: DiceRoll, at: number): DiceEntry[] {
  const sides = Number(/d(\d+)/i.exec(roll.diceType ?? '')?.[1] ?? 20)
  const values: unknown[] = Array.isArray(roll.raw) && roll.raw.length > 0 ? roll.raw : [roll.result]
  return values
    .filter((value): value is number => Number.isInteger(value))
    .map(value => ({ kind: 'dice', at, who: roll.author || 'Jogador', sides, value }))
}

export function toAttackEntry(attack: Attack, at: number): AttackEntry {
  return {
    kind: 'attack',
    at,
    who: attack.attacker || 'Alguém',
    target: attack.target || '',
    round: attack.round || 1,
    damage: attack.hit ? attack.damage || 0 : 0,
    critical: attack.attackRoll === 20,
  }
}

export function recordDice(sessionCode: string, roll: DiceRoll & { modifier?: number }) {
  const entries = toDiceEntries(roll, Date.now())
  append(entries)
  sendDice(sessionCode, entries, Number(roll.modifier) || 0)
}

export function recordAttack(sessionCode: string, attack: Attack) {
  const entry = toAttackEntry(attack, Date.now())
  append([entry])
  sendAttack(sessionCode, entry, { kind: attack.attackType, roll: attack.attackRoll, details: attack.details })
}

export function getDay(at: number): string {
  const date = new Date(at)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-')
}

export function summarize(entries: LogEntry[]): Summary {
  const attacks = entries.filter(entry => entry.kind === 'attack')
  const d20 = entries.filter(entry => entry.kind === 'dice').filter(entry => entry.sides === 20)
  const totals = new Map<string, number>()
  for (const attack of attacks) totals.set(attack.who, (totals.get(attack.who) ?? 0) + attack.damage)
  return {
    damage: attacks.reduce((sum, attack) => sum + attack.damage, 0),
    attacks: attacks.length,
    hits: attacks.filter(attack => attack.damage > 0).length,
    criticals: attacks.filter(attack => attack.critical).length,
    rolls: d20.length,
    average: d20.length > 0 ? d20.reduce((sum, roll) => sum + roll.value, 0) / d20.length : null,
    strongest: [...totals].map(([who, damage]) => ({ who, damage })).filter(item => item.damage > 0).sort((a, b) => b.damage - a.damage),
  }
}
