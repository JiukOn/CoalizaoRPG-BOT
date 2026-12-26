import type { ContentRecord } from '../record.ts'

export type AuraRecord = ContentRecord & {
  effect: Record<string, string>
  icon: string
  color: string
}

export const BASE_AURAS = Object.values(import.meta.glob<AuraRecord>('./*.json', { eager: true, import: 'default' }))

export const AURA_RULES = {
  activationVoluntary: '1d4 XP (limite XP >= 0)',
  activationInvoluntary: 'Momentos de tensão (Mestre), teste 1d20 > 12',
  range: '6 + Nível do personagem (metros)',
  duration: '2 turnos',
}
