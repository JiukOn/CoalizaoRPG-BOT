import { getFinalAttribute } from './attributes.ts'
import type { Attribute } from './attributes.ts'
import { rollDice } from './dice.ts'
import { effectName, getEffects } from './effects.ts'
import type { ActiveEffect } from './effects.ts'
import type { Entity } from './entity.ts'
import { METERS_PER_SQUARE } from './pathfinding.ts'
import { randomInt } from './random.ts'
import type { Random } from './random.ts'

export const AURA_TURNS = 2

export type AuraTrigger = 'voluntary' | 'involuntary'

export interface Positioned {
  mapX?: number | null
  mapY?: number | null
}

interface AuraRule {
  resistance?: { attributes: Attribute[]; disadvantage?: boolean }
  onSuccess?: string
  always?: ActiveEffect[]
  onFailure?: () => ActiveEffect[]
  note?: string
}

const lasting = (id: string, name: string, category = 'condicao'): ActiveEffect => ({ id, name, category, turnsRemaining: AURA_TURNS, turnsActive: 0 })
const under = (id: string, name: string) => lasting(`under_${id}`, `Sob a aura ${name}`, 'aura')

const RULES: Record<string, AuraRule> = {
  sorrow: { resistance: { attributes: ['res'] }, onFailure: () => [lasting('fear', 'Medo', 'psicologico_ativo')], note: 'Os traumas dele ficam mais fortes.' },
  disorder: { resistance: { attributes: ['res'] }, onFailure: () => [lasting('confusion', 'Confusão', 'psicologico_ativo')] },
  tyrant: { resistance: { attributes: ['res'], disadvantage: true }, note: 'Debuffs e maldições ficam mais fortes, a critério do Mestre.' },
  oppressor: { resistance: { attributes: ['res', 'frc'], disadvantage: true }, onFailure: () => [lasting('weakness', 'Fraqueza'), lasting('slowness', 'Lentidão')] },
  inspiration: {
    resistance: { attributes: ['res'] },
    always: [under('inspiration', 'Inspiração')],
    onFailure: () => [lasting(rollDice(1, 4)[0]! <= 2 ? 'low_confidence_frc' : 'low_confidence_dex', 'Perda de Confiança')],
  },
  concealment: { always: [under('concealment', 'Ocultação')] },
  harmony: { always: [under('harmony', 'Harmonia')] },
  revelation: { resistance: { attributes: ['int'] }, always: [under('revelation', 'Revelação')], onSuccess: 'Recebe uma pista vaga sobre um segredo.' },
  regeneration: { always: [under('regeneration', 'Regeneração')] },
  chaos: { always: [under('chaos', 'Caos')] },
}

export function auraRange(level: number): number {
  return 6 + level
}

export function distanceMeters(from: Positioned, to: Positioned, gridSize: number): number | null {
  if (from.mapX == null || from.mapY == null || to.mapX == null || to.mapY == null) return null
  const squares = Math.hypot(from.mapX - to.mapX, from.mapY - to.mapY) / gridSize
  return Math.round(squares * METERS_PER_SQUARE * 10) / 10
}

export function activateAura(trigger: AuraTrigger, xp: number, random: Random = Math.random) {
  if (trigger === 'voluntary') {
    const cost = randomInt(1, 4, random)
    return { xp: Math.max(0, xp - cost), note: `Custo: 1d4 = ${cost} de XP.` }
  }
  const d20 = randomInt(1, 20, random)
  return { xp, note: `Ativação involuntária: 1d20 = ${d20}, ${d20 > 12 ? 'maior que 12' : '12 ou menos'}.` }
}

function mergeEffects(entity: Entity, received: ActiveEffect[]): ActiveEffect[] {
  const current = getEffects(entity)
  const permanent = new Set(current.filter(effect => effect.turnsRemaining == null).map(effect => effect.id))
  const added = received.filter(effect => !permanent.has(effect.id))
  const replaced = new Set(added.map(effect => effect.id))
  return [...current.filter(effect => !replaced.has(effect.id)), ...added]
}

export function sustainAura(bearer: Entity, effect: ActiveEffect): ActiveEffect[] {
  return mergeEffects(bearer, [effect])
}

export function sufferAura(target: Entity, auraId: string): { effects: ActiveEffect[] | null; message: string } {
  const rule = RULES[auraId]
  if (!rule) return { effects: null, message: 'o Mestre aplica o efeito.' }
  const received = [...(rule.always ?? [])]
  const parts: string[] = []
  if (rule.resistance) {
    const { attributes, disadvantage } = rule.resistance
    const roll = Math.max(...rollDice(disadvantage ? 2 : 1, 20))
    const limit = Math.max(...attributes.map(attribute => getFinalAttribute(target, attribute))) / 2
    const resisted = roll < limit
    parts.push(`1d20 = ${roll} contra ${limit}, ${resisted ? 'passou' : 'falhou'}.`)
    if (resisted && rule.onSuccess) parts.push(rule.onSuccess)
    if (!resisted) {
      received.push(...(rule.onFailure?.() ?? []))
      if (rule.note) parts.push(rule.note)
    }
  }
  if (received.length > 0) parts.push(`Recebe ${received.map(effectName).join(' e ')}.`)
  return { effects: received.length > 0 ? mergeEffects(target, received) : null, message: parts.join(' ') }
}
