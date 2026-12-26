import { classeDoD20, type ClasseD20 } from '@coalizao/compartilhado/d20.ts'
import { randomInt } from './random.ts'
import type { Random } from './random.ts'

export type RollType = 'critical' | 'good' | 'neutral' | 'bad' | 'disaster'

export interface RollClass {
  label: string
  type: RollType
}

const D20_CLASSES: Record<ClasseD20, RollClass> = {
  critico: { label: 'Crítico!', type: 'critical' },
  bom: { label: 'Bom', type: 'good' },
  normal: { label: 'Normal', type: 'neutral' },
  ruim: { label: 'Ruim', type: 'bad' },
  desastre: { label: 'Desastre!', type: 'disaster' },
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
  return D20_CLASSES[classeDoD20(value)]
}

export function classifyD4(value: number): RollClass {
  if (value >= 4) return { label: 'Melhor', type: 'critical' }
  if (value === 3) return { label: 'Bom', type: 'good' }
  if (value === 2) return { label: 'Ruim', type: 'bad' }
  return { label: 'Pior', type: 'disaster' }
}
