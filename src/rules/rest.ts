import { ATTRIBUTE_KEYS } from './attributes.ts'
import type { Attribute } from './attributes.ts'

export type Losses = Partial<Record<Attribute, number>>

export interface RestState {
  hp: number
  maxHp: number
  enr: number
  maxEnr: number
  attributeLosses: Losses
}

interface RestRule {
  id: 'disaster' | 'bad' | 'normal' | 'good' | 'critical'
  label: string
  duration: string
  summary: string
  reduce: (loss: number, key: Attribute) => number
}

const RULES: Record<RestRule['id'], RestRule> = {
  disaster: {
    id: 'disaster',
    label: 'Desastre',
    duration: 'sem recuperação',
    summary: 'Perde 1 ponto de RES, não recupera nada e sofre um efeito adverso narrado pelo Mestre.',
    reduce: (loss, key) => (key === 'res' ? loss + 1 : loss),
  },
  bad: {
    id: 'bad',
    label: 'Ruim',
    duration: 'até 4 horas',
    summary: 'Recupera até 1 ponto de VIT e 1 de ENR.',
    reduce: (loss, key) => (key === 'vit' || key === 'enr' ? Math.max(0, loss - 1) : loss),
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    duration: 'até 6 horas',
    summary: 'Recupera até 1 ponto de cada atributo reduzido.',
    reduce: loss => Math.max(0, loss - 1),
  },
  good: {
    id: 'good',
    label: 'Bom',
    duration: 'até 8 horas',
    summary: 'Recupera metade do que perdeu. Pode fazer um teste para desativar um efeito psicológico e um para curar doença.',
    reduce: loss => Math.floor(loss / 2),
  },
  critical: {
    id: 'critical',
    label: 'Crítico',
    duration: 'qualquer duração',
    summary: 'Recupera tudo. Pode desativar um efeito psicológico sem teste e fazer um teste para curar doença.',
    reduce: () => 0,
  },
}

export function restRule(d20: number): RestRule {
  if (d20 <= 1) return RULES.disaster
  if (d20 <= 9) return RULES.bad
  if (d20 <= 12) return RULES.normal
  if (d20 <= 19) return RULES.good
  return RULES.critical
}

export function applyRest(state: RestState, d20: number) {
  const rule = restRule(d20)
  const before: Losses = {
    ...state.attributeLosses,
    vit: Math.max(0, state.maxHp - state.hp),
    enr: Math.max(0, state.maxEnr - state.enr),
  }
  const after = Object.fromEntries(ATTRIBUTE_KEYS.map(key => [key, rule.reduce(before[key] ?? 0, key)])) as Record<Attribute, number>
  const { vit, enr, ...others } = after
  return {
    rule,
    changes: {
      hp: state.maxHp - vit,
      enr: state.maxEnr - enr,
      attributeLosses: Object.fromEntries(Object.entries(others).filter(([, loss]) => loss > 0)) as Losses,
    },
  }
}
