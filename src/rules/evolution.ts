import { ATTRIBUTE_KEYS } from './attributes.ts'
import type { AttributeValues } from './attributes.ts'
import type { Entity } from './entity.ts'

export interface GameClass {
  id: string
  name: string | object
  description?: string | object
  multipliers: AttributeValues
  legacyAbilityId?: string | null
  evolved_class?: { isevolved: boolean; class_base_id: string[] }
}

export type Evolver = Entity & { abilities?: unknown; evolution?: string | null }

interface AbilitySlots {
  legacy?: string
  active?: Record<string, string>
  [key: string]: unknown
}

const EVOLUTION_LEVEL = 5
const TRANSEVOLUTION_LEVEL = 10
const TRANSEVOLUTION_SUM = 43

export const TRANSEVOLUTIONS = [
  { id: 'ascendente', name: 'Ascendente', text: 'Atinge o limite da classe. A evolução completa a classe e a habilidade dela.' },
  { id: 'transcendente', name: 'Transcendente', text: 'Supera a própria classe. Ela muda um pouco, e o jogador aprende uma habilidade criada só para ele.' },
  { id: 'descendente', name: 'Descendente', text: 'Fez contrato com um transcendente antes. Muda a classe pelas conquistas dos dois e recebe uma habilidade exclusiva e a habilidade assinatura do contratado.' },
] as const

export function listEvolutions(hero: Evolver, classes: GameClass[]): GameClass[] {
  if (Number(hero.level) < EVOLUTION_LEVEL) return []
  return classes.filter(({ evolved_class: origin }) => origin?.isevolved && origin.class_base_id.includes(hero.classId ?? ''))
}

export function getBaseSum({ attributes }: Evolver): number {
  return ATTRIBUTE_KEYS.reduce((sum, key) => sum + (Number(attributes?.[key]) || 0), 0)
}

export function canTransevolve(hero: Evolver): boolean {
  return Number(hero.level) >= TRANSEVOLUTION_LEVEL && !hero.evolution && getBaseSum(hero) > TRANSEVOLUTION_SUM
}

function keepOldLegacy(abilities: unknown, legacy: string | null | undefined) {
  if (Array.isArray(abilities)) {
    const known = abilities.some(ability => (ability?.id ?? ability) === legacy)
    return legacy && !known ? [...abilities as unknown[], legacy] : abilities
  }
  const slots = (abilities ?? {}) as AbilitySlots
  if (!legacy || slots.legacy === legacy) return slots
  const active = Object.fromEntries(Object.entries(slots.active ?? {}).map(([slot, id]) => [slot, id === legacy ? '' : id]))
  if (slots.legacy) {
    const free = Object.keys(active).find(slot => !active[slot]) ?? String(Object.keys(active).length + 1)
    active[free] = slots.legacy
  }
  return { ...slots, legacy, active }
}

export function evolve(hero: Evolver, target: GameClass) {
  return {
    classId: target.id,
    multipliers: { ...target.multipliers },
    abilities: keepOldLegacy(hero.abilities, target.legacyAbilityId),
  }
}
