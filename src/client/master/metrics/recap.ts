import { getDay, summarize } from './tableLog.ts'
import type { AttackEntry, LogEntry } from './tableLog.ts'

export interface Recap {
  damage: number
  attacks: number
  rolls: number
  natural20: number
  natural1: number
  strongest: AttackEntry | null
}

export function buildRecap(entries: LogEntry[], now: number): Recap {
  const today = entries.filter(entry => getDay(entry.at) === getDay(now))
  const summary = summarize(today)
  const d20 = today.filter(entry => entry.kind === 'dice').filter(entry => entry.sides === 20)
  const hits = today.filter(entry => entry.kind === 'attack').filter(attack => attack.damage > 0)
  return {
    damage: summary.damage,
    attacks: summary.attacks,
    rolls: summary.rolls,
    natural20: d20.filter(roll => roll.value === 20).length,
    natural1: d20.filter(roll => roll.value === 1).length,
    strongest: hits.reduce<AttackEntry | null>((best, attack) => (best && best.damage >= attack.damage ? best : attack), null),
  }
}

export function describeStrongest(attack: AttackEntry): string {
  return `${attack.damage} de dano, de ${attack.who}${attack.target ? ` em ${attack.target}` : ''}`
}

export function toRecapText(recap: Recap): string {
  return [
    'Resumo da sessão de hoje',
    `Dano causado: ${recap.damage} em ${recap.attacks} ${recap.attacks === 1 ? 'ataque' : 'ataques'}`,
    ...(recap.strongest ? [`Golpe mais forte: ${describeStrongest(recap.strongest)}`] : []),
    `Rolagens de d20: ${recap.rolls}, com ${recap.natural20} de valor 20 e ${recap.natural1} de valor 1`,
  ].join('\n')
}
