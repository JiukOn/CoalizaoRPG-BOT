import { getI18nText } from '../../shared/utils/entityFormatting.js'
import type { Attribute } from './attributes.ts'
import { rollDice } from './dice.ts'
import type { Entity } from './entity.ts'

export interface ActiveEffect {
  id?: string
  name?: string | object
  category?: string
  damage?: string | null
  turnsRemaining?: number | null
  turnsActive?: number
  turnsAtZero?: number
  triggered?: boolean
  [key: string]: unknown
}

export interface TurnBlock {
  action: boolean
  movement: boolean
  reason: string
}

type MaybeEntity = Entity | null | undefined
type Losses = Partial<Record<Attribute, number>>

export type TestAction = 'attack' | 'ability' | 'test'

export interface TestOptions {
  attribute: Attribute
  action?: TestAction
  advantage?: boolean
  disadvantage?: boolean
}

const LASTING_LOSSES: Record<string, Losses> = {
  anxiety: { crm: 1 },
  depression: { crm: 2 },
}

const TRIGGERED_LOSSES: Record<string, Losses> = {
  black_blood: { dex: 1, frc: 1, pre: 1 },
  arrhythmia: { dex: 1, vit: 1 },
  aphasia: { crm: 2 },
  prosopagnosia: { crm: 1 },
}

const IMMOBILIZING = ['locked', 'unconscious']
const CONFUSION_HARM_LIMIT = 7

export const WITHOUT_RULE = ['burning', 'freezing', 'short_circuit', 'aging', 'rejuvenation']
export const NARRATED = ['servitude', 'no_swim', 'dyslexia']

export const MOMENT_TESTS: Record<string, { label: string; needsRoll: boolean }> = {
  arrhythmia: { label: 'Alto esforço', needsRoll: true },
  prosopagnosia: { label: 'Reconhecer alguém', needsRoll: true },
  aphasia: { label: 'Forçado a falar', needsRoll: false },
}

export function getEffects(entity: MaybeEntity): ActiveEffect[] {
  return Array.isArray(entity?.effects) ? entity.effects : []
}

export function hasEffect(entity: MaybeEntity, id: string): boolean {
  return getEffects(entity).some(effect => effect.id === id)
}

export function effectName(effect: ActiveEffect): string {
  return getI18nText(effect.name) || effect.id || 'Efeito'
}

export function getEffectLoss(entity: MaybeEntity, attribute: Attribute): number {
  return getEffects(entity).reduce((total, { id = '', triggered }) => (
    total + (LASTING_LOSSES[id]?.[attribute] ?? 0) + (triggered ? TRIGGERED_LOSSES[id]?.[attribute] ?? 0 : 0)
  ), 0)
}

function findImmobilizing(entity: MaybeEntity): ActiveEffect | undefined {
  return getEffects(entity).find(effect => IMMOBILIZING.includes(effect.id ?? ''))
}

export function isHelpless(entity: MaybeEntity): boolean {
  return findImmobilizing(entity) !== undefined
}

export function getBlock(entity: MaybeEntity): TurnBlock | null {
  const immobilizing = findImmobilizing(entity)
  if (immobilizing) return { action: true, movement: true, reason: effectName(immobilizing) }
  return entity?.turnBlock ?? null
}

export function canAct(entity: MaybeEntity): boolean {
  return !getBlock(entity)?.action
}

export function canMove(entity: MaybeEntity): boolean {
  return !getBlock(entity)?.movement
}

export function getTestModifier(entity: MaybeEntity, attribute: Attribute): number {
  let modifier = 0
  if (attribute === 'frc' && hasEffect(entity, 'weakness')) modifier -= 2
  if (attribute === 'pre' && hasEffect(entity, 'nausea')) modifier -= 2
  return modifier
}

export function rollTest(entity: MaybeEntity, { attribute, action = 'test', advantage = false, disadvantage = false }: TestOptions) {
  const confused = hasEffect(entity, 'confusion')
  const restricted = action === 'ability' && hasEffect(entity, 'restriction_curse')
  const worse = disadvantage || confused || restricted
  const mode = advantage === worse ? 'normal' : worse ? 'disadvantage' : 'advantage'
  const results = rollDice(mode === 'normal' ? 1 : 2, 20)
  const picked = mode === 'disadvantage' ? Math.min(...results) : Math.max(...results)
  const unlucky = picked === 20 && hasEffect(entity, 'bad_luck')
  const roll = unlucky ? 19 : picked
  const modifier = getTestModifier(entity, attribute)
  const selfDamage = confused && roll <= CONFUSION_HARM_LIMIT ? rollDice(1, 4)[0]! : 0
  const notes = [
    confused && 'Confusão: dado de prejuízo',
    restricted && 'Restrição: dado de prejuízo',
    unlucky && 'Azar: o 20 não vale como crítico',
    modifier < 0 && `${attribute === 'frc' ? 'Fraqueza' : 'Náusea'}: ${modifier} no dado`,
    selfDamage > 0 && `Confusão: ${selfDamage} de dano em si`,
  ].filter(note => typeof note === 'string')
  return { results, roll, mode, modifier, selfDamage, notes }
}

export function rollMovementDie(entity: MaybeEntity) {
  const slow = hasEffect(entity, 'slowness')
  const sick = hasEffect(entity, 'nausea')
  const results = rollDice(slow ? 2 : 1, 4)
  return {
    results,
    roll: Math.max(1, Math.min(...results) - (sick ? 1 : 0)),
    notes: [slow && 'Lentidão: dado de prejuízo', sick && 'Náusea: -1 no dado'].filter(note => typeof note === 'string'),
  }
}

export function triggerMomentTest(entity: MaybeEntity, id: string) {
  const test = MOMENT_TESTS[id]
  const effect = getEffects(entity).find(current => current.id === id)
  if (!test || !effect) return null
  const roll = test.needsRoll ? rollDice(1, 4)[0]! : null
  const triggered = roll === null || roll <= 2
  const outcome = triggered ? 'os atributos caem até o próximo turno' : 'nada acontece'
  return {
    effects: getEffects(entity).map(current => (current === effect ? { ...current, triggered } : current)),
    message: `${effectName(effect)}${roll === null ? '' : `, 1d4 = ${roll}`}: ${outcome}.`,
  }
}
