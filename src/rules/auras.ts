import { randomInt } from './random.ts'
import type { Random } from './random.ts'

export const AURA_TURNS = 2

export type AuraTrigger = 'voluntary' | 'involuntary'

export function auraRange(level: number): number {
  return 6 + level
}

export function activateAura(trigger: AuraTrigger, xp: number, random: Random = Math.random) {
  if (trigger === 'voluntary') {
    const cost = randomInt(1, 4, random)
    return { xp: Math.max(0, xp - cost), note: `Custo: 1d4 = ${cost} de XP.` }
  }
  const d20 = randomInt(1, 20, random)
  return { xp, note: `Ativação involuntária: 1d20 = ${d20}, ${d20 > 12 ? 'maior que 12' : '12 ou menos'}.` }
}
