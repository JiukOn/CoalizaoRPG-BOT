import { getI18nText } from '../../shared/utils/entityFormatting.js'
import { getAbilityUse } from './abilityUses.ts'
import { ATTRIBUTE_KEYS } from './attributes.ts'
import type { Attribute } from './attributes.ts'
import { rollDice } from './dice.ts'
import { getEffects } from './effects.ts'
import type { Entity } from './entity.ts'

export const CATCHPHRASE = 'catchphrase'

const TURNS = 2
const REPEAT_LIMIT = 16

export interface Catchphrase {
  text: string
  attribute: Attribute | null
  value: number
}

export function getCatchphrase(entity: Entity | null | undefined): Catchphrase | null {
  const raw = entity?.catchphrase
  const text = getI18nText(raw).trim()
  if (!text) return null
  const details = (typeof raw === 'object' ? raw : {}) as { attribute_id?: string; value?: number }
  return {
    text,
    attribute: ATTRIBUTE_KEYS.find(key => key === details.attribute_id) ?? null,
    value: Number(details.value) || 1,
  }
}

export function hasSpoken(entity: Entity): boolean {
  return Boolean(getAbilityUse(entity, CATCHPHRASE).said)
}

export function speak(entity: Entity, chosen?: Attribute) {
  const phrase = getCatchphrase(entity)
  if (!phrase) return { refusal: 'Seu herói ainda não tem uma frase de efeito.' }
  const attribute = phrase.attribute ?? chosen
  if (!attribute) return { refusal: 'Escolha o atributo da frase de efeito.' }
  const { said, cooldown } = getAbilityUse(entity, CATCHPHRASE)
  if (cooldown) return { refusal: 'Você já falou a frase de efeito neste turno.' }

  const roll = said ? rollDice(1, 20)[0]! : null
  const abilityUses = { ...entity.abilityUses, [CATCHPHRASE]: { said: true, cooldown: 1 } }
  const line = `“${phrase.text}”`
  const test = roll === null ? '' : ` Para repetir, 1d20 = ${roll}.`
  if (roll !== null && roll <= REPEAT_LIMIT) {
    return { changes: { abilityUses }, message: `${line}${test} Precisava passar de ${REPEAT_LIMIT}, sem efeito.` }
  }
  const effect = { id: CATCHPHRASE, name: 'Frase de efeito', category: 'frase', turnsRemaining: TURNS, tests: [{ attribute, value: phrase.value }] }
  return {
    changes: { abilityUses, effects: [...getEffects(entity).filter(({ id }) => id !== CATCHPHRASE), effect] },
    message: `${line}${test} +${phrase.value} nos testes de ${attribute.toUpperCase()} por ${TURNS} turnos.`,
  }
}
