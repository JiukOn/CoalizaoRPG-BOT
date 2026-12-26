import { getAttributeBonus } from './attributes.ts'
import type { Attribute } from './attributes.ts'
import { hasEffect, rollTest } from './effects.ts'
import type { Entity } from './entity.ts'

export const STEALTH_MODES = [
  { id: 'environment', label: 'Ambiental', attribute: 'dex', hint: 'Sombras, arbustos e multidões' },
  { id: 'social', label: 'Social', attribute: 'crm', hint: 'Disfarces, blefes e falsas identidades' },
  { id: 'intrusion', label: 'Invasão', attribute: 'pre', hint: 'Trancas, armadilhas e locais restritos' },
] as const satisfies { id: string; label: string; attribute: Attribute; hint: string }[]

export type StealthMode = (typeof STEALTH_MODES)[number]['id']
export type StealthLevel = 'hidden' | 'partial'

export interface StealthState {
  active: boolean
  mode?: StealthMode
  score?: number | null
  level?: StealthLevel
  turns?: number
  needsRetest?: boolean
}

type MaybeEntity = Entity | null | undefined

const COUNTERPARTS: Partial<Record<Attribute, Attribute>> = { dex: 'pre', crm: 'int', pre: 'dex' }
const TURNS_BETWEEN_TESTS = 2
export const VISIBLE: StealthState = { active: false }

function modeOf(id: string | undefined) {
  return STEALTH_MODES.find(mode => mode.id === id) ?? STEALTH_MODES[0]
}

function readRoll(roll: number): { level: StealthLevel | null; text: string } {
  if (roll <= 1) return { level: null, text: 'Desastre: faz barulho, chama a atenção ou aciona uma armadilha.' }
  if (roll <= 5) return { level: null, text: 'Foi percebido, mas pode tentar se justificar com um teste de CRM.' }
  if (roll <= 9) return { level: 'partial', text: 'Parcialmente oculto, com ações limitadas.' }
  return { level: 'hidden', text: 'Oculto.' }
}

export function isHidden(entity: MaybeEntity): boolean {
  return entity?.stealth?.active === true && entity.stealth.level === 'hidden'
}

export function rollStealth(entity: MaybeEntity, modeId: string, options: { advantage?: boolean; disadvantage?: boolean } = {}) {
  const mode = modeOf(modeId)
  const test = rollTest(entity, { attribute: mode.attribute, action: 'stealth', ...options })
  const bonus = getAttributeBonus(entity, mode.attribute) + test.modifier
  const score = test.roll + bonus
  const { level, text } = readRoll(test.roll)
  const stealth: StealthState = level ? { active: true, mode: mode.id, score, level, turns: 0, needsRetest: false } : VISIBLE
  return { ...test, bonus, score, stealth, message: `Furtividade ${mode.label.toLowerCase()}: ${test.roll} + ${bonus} = ${score}. ${text}` }
}

export function rollPerception(observer: MaybeEntity, target: MaybeEntity) {
  const mode = modeOf(target?.stealth?.mode)
  const attribute = COUNTERPARTS[mode.attribute]!
  const test = rollTest(observer, {
    attribute,
    disadvantage: hasEffect(observer, 'under_concealment') && hasEffect(target, 'aura_concealment'),
  })
  const total = test.roll + getAttributeBonus(observer, attribute) + test.modifier
  const score = target?.stealth?.score ?? 0
  return { ...test, attribute, total, score, noticed: score <= total }
}

export function passStealthTurn(entity: MaybeEntity): StealthState | null {
  if (!entity?.stealth?.active) return null
  const turns = (entity.stealth.turns ?? 0) + 1
  return { ...entity.stealth, turns, needsRetest: turns >= TURNS_BETWEEN_TESTS }
}
