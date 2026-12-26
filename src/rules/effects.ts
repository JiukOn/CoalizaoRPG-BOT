import { getI18nText } from '../../shared/utils/entityFormatting.js'
import type { Attribute } from './attributes.ts'
import { rollDice } from './dice.ts'
import type { Entity } from './entity.ts'

export interface TestBonus {
  attribute?: Attribute
  action?: TestAction
  value: number
}

export interface ActiveEffect {
  id?: string
  name?: string | object
  category?: string
  damage?: string | null
  turnsRemaining?: number | null
  turnsActive?: number
  turnsAtZero?: number
  triggered?: boolean
  attributes?: Losses
  tests?: TestBonus[]
  calms?: { value: number; effect?: string; once?: boolean }
  [key: string]: unknown
}

export interface TurnBlock {
  action: boolean
  movement: boolean
  reason: string
}

type MaybeEntity = Entity | null | undefined
type Losses = Partial<Record<Attribute, number>>

export type TestAction = 'attack' | 'ability' | 'test' | 'stealth' | 'investigation'

export interface TestOptions {
  attribute: Attribute
  action?: TestAction
  advantage?: boolean
  disadvantage?: boolean
}

const LASTING_LOSSES: Record<string, Losses> = {
  anxiety: { crm: 1 },
  depression: { crm: 2 },
  low_confidence_frc: { frc: 1 },
  low_confidence_dex: { dex: 1 },
  aura_revelation: { res: 1 },
}

const TRIGGERED_LOSSES: Record<string, Losses> = {
  black_blood: { dex: 1, frc: 1, pre: 1 },
  arrhythmia: { dex: 1, vit: 1 },
  aphasia: { crm: 2 },
  prosopagnosia: { crm: 1 },
}

const revelationBonus = (attribute: Attribute, action: TestAction) => (action === 'investigation' && (attribute === 'int' || attribute === 'pre') ? 3 : 0)

const AURA_MODIFIERS: Record<string, { name: string; modifier: (attribute: Attribute, action: TestAction) => number }> = {
  aura_chaos: { name: 'Caos', modifier: () => 2 },
  aura_inspiration: { name: 'Inspiração', modifier: () => 2 },
  under_inspiration: { name: 'Inspiração', modifier: () => 2 },
  aura_concealment: { name: 'Ocultação', modifier: (_, action) => (action === 'stealth' ? 2 : 0) },
  under_concealment: { name: 'Ocultação', modifier: attribute => (attribute === 'pre' ? -3 : 0) },
  aura_harmony: { name: 'Harmonia', modifier: attribute => (attribute === 'crm' ? 3 : 0) },
  under_harmony: { name: 'Harmonia', modifier: (attribute, action) => (action === 'attack' ? -1 : 0) + (attribute === 'crm' ? 3 : 0) },
  aura_revelation: { name: 'Revelação', modifier: revelationBonus },
  under_revelation: { name: 'Revelação', modifier: revelationBonus },
}

const IMMOBILIZING = ['locked', 'unconscious']
const CONFUSION_HARM_LIMIT = 7

export const WITHOUT_RULE = ['aging', 'rejuvenation']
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
  return getEffects(entity).reduce((total, { id = '', triggered, attributes }) => (
    total - (attributes?.[attribute] ?? 0) + (LASTING_LOSSES[id]?.[attribute] ?? 0) + (triggered ? TRIGGERED_LOSSES[id]?.[attribute] ?? 0 : 0)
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

function listTestModifiers(entity: MaybeEntity, attribute: Attribute, action: TestAction) {
  const fromAuras = getEffects(entity).flatMap(({ id = '' }) => {
    const aura = AURA_MODIFIERS[id]
    return aura ? [{ name: `Aura ${aura.name}`, value: aura.modifier(attribute, action) }] : []
  })
  const fromTests = getEffects(entity).flatMap(effect => (effect.tests ?? [])
    .filter(bonus => (bonus.attribute ?? attribute) === attribute && (bonus.action ?? action) === action)
    .map(({ value }) => ({ name: effectName(effect), value })))
  return [
    { name: 'Fraqueza', value: attribute === 'frc' && hasEffect(entity, 'weakness') ? -2 : 0 },
    { name: 'Náusea', value: attribute === 'pre' && hasEffect(entity, 'nausea') ? -2 : 0 },
    ...fromAuras,
    ...fromTests,
  ].filter(({ value }) => value !== 0)
}

export function getAuraEnergyCost(entity: MaybeEntity): number {
  return hasEffect(entity, 'aura_chaos') || hasEffect(entity, 'under_chaos') ? 1 : 0
}

export function rollTest(entity: MaybeEntity, { attribute, action = 'test', advantage = false, disadvantage = false }: TestOptions) {
  const confused = hasEffect(entity, 'confusion')
  const restricted = action === 'ability' && hasEffect(entity, 'restriction_curse')
  const chaotic = hasEffect(entity, 'under_chaos')
  const worse = disadvantage || confused || restricted || chaotic
  const mode = advantage === worse ? 'normal' : worse ? 'disadvantage' : 'advantage'
  const results = rollDice(mode === 'normal' ? 1 : 2, 20)
  const picked = mode === 'disadvantage' ? Math.min(...results) : Math.max(...results)
  const unlucky = picked === 20 && hasEffect(entity, 'bad_luck')
  const roll = unlucky ? 19 : picked
  const modifiers = listTestModifiers(entity, attribute, action)
  const modifier = modifiers.reduce((total, { value }) => total + value, 0)
  const selfDamage = confused && roll <= CONFUSION_HARM_LIMIT ? rollDice(1, 4)[0]! : 0
  const notes = [
    confused && 'Confusão: dado de prejuízo',
    restricted && 'Restrição: dado de prejuízo',
    chaotic && 'Aura Caos: dado de prejuízo',
    unlucky && 'Azar: o 20 não vale como crítico',
    ...modifiers.map(({ name, value }) => `${name}: ${value > 0 ? '+' : ''}${value} no dado`),
    selfDamage > 0 && `Confusão: ${selfDamage} de dano em si`,
  ].filter(note => typeof note === 'string')
  return { results, roll, mode, modifier, selfDamage, notes }
}

export function rollMovementDie(entity: MaybeEntity) {
  const slow = hasEffect(entity, 'slowness')
  const frozen = hasEffect(entity, 'freezing')
  const sick = hasEffect(entity, 'nausea')
  const results = rollDice(slow || frozen ? 2 : 1, 4)
  return {
    results,
    roll: Math.max(1, Math.min(...results) - (sick ? 1 : 0)),
    notes: [slow && 'Lentidão: dado de prejuízo', frozen && 'Congelamento: dado de prejuízo', sick && 'Náusea: -1 no dado'].filter(note => typeof note === 'string'),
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
