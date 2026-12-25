import { randomInt } from './random.ts'
import type { Random } from './random.ts'

export type RollType = 'critical' | 'good' | 'neutral' | 'bad' | 'disaster'

export interface RollClass {
  label: string
  type: RollType
}

export function rollDie(faces: number, random: Random = Math.random): number {
  if (faces !== 20 && faces !== 4) {
    throw new Error(`O sistema COALIZÃO usa apenas d20 e d4. O d${faces} não é permitido.`)
  }
  return randomInt(1, faces, random)
}

export function rollDice(count: number, faces: number, random: Random = Math.random): number[] {
  return Array.from({ length: count }, () => rollDie(faces, random))
}

export function classifyD20(value: number): RollClass {
  if (value >= 20) return { label: 'Crítico!', type: 'critical' }
  if (value >= 13) return { label: 'Bom', type: 'good' }
  if (value >= 10) return { label: 'Normal', type: 'neutral' }
  if (value >= 2) return { label: 'Ruim', type: 'bad' }
  return { label: 'Desastre!', type: 'disaster' }
}

export function classifyD4(value: number): RollClass {
  if (value >= 4) return { label: 'Melhor', type: 'critical' }
  if (value === 3) return { label: 'Bom', type: 'good' }
  if (value === 2) return { label: 'Ruim', type: 'bad' }
  return { label: 'Pior', type: 'disaster' }
}
