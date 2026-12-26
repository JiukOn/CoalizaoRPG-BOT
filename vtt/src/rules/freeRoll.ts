import { classifyD20, classifyD4, rollDice, type RollClass } from './dice.ts'

export type RollMode = 'normal' | 'advantage' | 'disadvantage'

interface FreeRollOptions {
  count?: number
  sides: 4 | 20
  modifier?: number
  mode?: RollMode
}

export interface FreeRoll {
  formula: string
  raw: number[]
  kept: number[]
  result: number
  classification?: RollClass
}

export const MODE_TAGS: Record<string, string> = { advantage: ' (Vantagem)', disadvantage: ' (Desvantagem)', normal: '' }

const signed = (value: number) => (value >= 0 ? `+${value}` : `${value}`)

export const classifyDie = (sides: 4 | 20, value: number) => (sides === 20 ? classifyD20 : classifyD4)(value)

export function rollFree({ count = 1, sides, modifier = 0, mode = 'normal' }: FreeRollOptions): FreeRoll {
  const picks = mode !== 'normal' && sides === 20 && count === 1
  const raw = rollDice(picks ? 2 : count, sides)
  const kept = picks ? [mode === 'advantage' ? Math.max(...raw) : Math.min(...raw)] : raw
  const result = kept.reduce((sum, die) => sum + die, modifier)
  return {
    formula: `${count}d${sides}${modifier === 0 ? '' : signed(modifier)}${picks ? MODE_TAGS[mode] : ''}`,
    raw,
    kept,
    result,
    ...(count === 1 ? { classification: classifyDie(sides, kept[0]!) } : {}),
  }
}

export function describeFreeRoll(roller: string, { formula, raw, result, classification }: FreeRoll, label = ''): string {
  return `**${roller}** rolou ${formula}${label ? `, ${label}` : ''}: [${raw.join(', ')}] = **${result}**${classification ? `, *${classification.label}*` : ''}`
}
