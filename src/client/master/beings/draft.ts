import { getI18nText } from '@shared/utils/entityFormatting.js'
import { ATTRIBUTE_KEYS, mapAttributes, type Attribute, type AttributeValues } from '../../../rules/attributes.ts'
import { getCatchphrase } from '../../../rules/catchphrase.ts'
import { normalizeEquipment, type Equipment } from '../../../rules/equipment.ts'
import type { GameClass } from '../../../rules/evolution.ts'
import { getTotalPointsForLevel } from '../../../rules/level.ts'

export type StoredBeing = Record<string, unknown> & { id?: string | number }

interface AbilitySlots {
  legacy?: string
  myth?: string
  active?: Record<string, string>
  passive?: Record<string, string>
}

export interface HeroDraft {
  name: string
  surname: string
  age: number
  species: string
  species2: string
  personality: string
  aura: string
  tendencies: string[]
  alignments: string[]
  appearance: string
  history: string
  password: string
  tokenImage: string | null
  catchphrase: string
  catchphraseAttribute: Attribute | ''
  catchphraseValue: number
  level: number
  classId: string
  multipliers: Partial<AttributeValues>
  attributes: AttributeValues
  abilities: unknown
  equipment: Equipment
}

const NO_ABILITIES: AbilitySlots = { legacy: '', active: {}, passive: {}, myth: '' }

export function keepText(original: unknown, text: string): unknown {
  const trimmed = text.trim()
  return trimmed === getI18nText(original).trim() ? original ?? '' : trimmed
}

function fillSlot(slots: Record<string, string> | undefined, id: string): Record<string, string> {
  const filled = { ...slots }
  const free = Object.keys(filled).find(slot => !filled[slot]) ?? String(Object.keys(filled).length + 1)
  return { ...filled, [free]: id }
}

export function addAbility(abilities: unknown, id: string, group: string): unknown {
  if (Array.isArray(abilities)) return [...abilities as unknown[], id]
  const slots = (abilities ?? NO_ABILITIES) as AbilitySlots
  if (group === 'myth' && !slots.myth) return { ...slots, myth: id }
  return group === 'passive'
    ? { ...slots, passive: fillSlot(slots.passive, id) }
    : { ...slots, active: fillSlot(slots.active, id) }
}

export function removeAbility(abilities: unknown, id: string): unknown {
  if (Array.isArray(abilities)) return (abilities as (string | { id?: string })[]).filter(ability => (typeof ability === 'string' ? ability : ability.id) !== id)
  const slots = (abilities ?? NO_ABILITIES) as AbilitySlots
  const clear = (group: Record<string, string> = {}) => Object.fromEntries(Object.entries(group).map(([slot, held]) => [slot, held === id ? '' : held]))
  return {
    ...slots,
    legacy: slots.legacy === id ? '' : slots.legacy ?? '',
    myth: slots.myth === id ? '' : slots.myth ?? '',
    active: clear(slots.active),
    passive: clear(slots.passive),
  }
}

export function chooseClass(draft: HeroDraft, next: GameClass & { lockEnr?: boolean } | undefined, previous: GameClass | undefined): HeroDraft {
  const slots = draft.abilities as AbilitySlots
  const isLegacyFromClass = !Array.isArray(draft.abilities) && (slots.legacy || '') === (previous?.legacyAbilityId || '')
  return {
    ...draft,
    classId: next?.id ?? '',
    multipliers: next ? { ...next.multipliers } : mapAttributes(() => 1),
    attributes: next?.lockEnr ? { ...draft.attributes, enr: 0 } : draft.attributes,
    abilities: isLegacyFromClass ? { ...slots, legacy: next?.legacyAbilityId || '' } : draft.abilities,
  }
}

export function getPointsLeft({ level, attributes }: Pick<HeroDraft, 'level' | 'attributes'>): number {
  return getTotalPointsForLevel(level) - ATTRIBUTE_KEYS.reduce((sum, key) => sum + attributes[key], 0)
}

interface Finders {
  toSpeciesId: (value: unknown) => string
  toTendencies: (value: unknown) => string[]
}

export function toHeroDraft(hero: StoredBeing | null, { toSpeciesId, toTendencies }: Finders): HeroDraft {
  const phrase = getCatchphrase(hero)
  const attributes = hero?.attributes as Partial<AttributeValues> | undefined
  return {
    name: getI18nText(hero?.name),
    surname: getI18nText(hero?.surname),
    age: Number(hero?.age) || 18,
    species: toSpeciesId(hero?.species || hero?.speciesPrimary),
    species2: toSpeciesId(hero?.species2 || hero?.speciesSecondary),
    personality: String(hero?.personality ?? ''),
    aura: String(hero?.aura ?? ''),
    tendencies: toTendencies(hero?.tendencies),
    alignments: Array.isArray(hero?.alignments) ? hero.alignments.map(String) : [],
    appearance: getI18nText(hero?.appearance),
    history: getI18nText(hero?.history || hero?.backstory),
    password: String(hero?.password ?? ''),
    tokenImage: (hero?.tokenImage as string | null | undefined) ?? null,
    catchphrase: phrase?.text ?? '',
    catchphraseAttribute: phrase?.attribute ?? '',
    catchphraseValue: phrase?.value ?? 1,
    level: Number(hero?.level) || 1,
    classId: String(hero?.classId ?? ''),
    multipliers: (hero?.multipliers as Partial<AttributeValues> | undefined) ?? mapAttributes(() => 1),
    attributes: mapAttributes(key => Number(attributes?.[key]) || 0),
    abilities: hero?.abilities ?? NO_ABILITIES,
    equipment: normalizeEquipment(hero?.equipment as Equipment | undefined),
  }
}

export function toHeroChanges(draft: HeroDraft, hero: StoredBeing | null): Record<string, unknown> {
  const { catchphrase, catchphraseAttribute, catchphraseValue, name, surname, appearance, history, ...rest } = draft
  const phrase = catchphrase.trim()
  const stored = hero?.catchphrase as { 'en-us'?: string } | string | undefined
  const english = typeof stored === 'object' && phrase === getI18nText(stored) ? stored['en-us'] : ''
  return {
    ...rest,
    name: keepText(hero?.name, name),
    surname: keepText(hero?.surname, surname),
    appearance: keepText(hero?.appearance, appearance),
    history: keepText(hero?.history || hero?.backstory, history),
    catchphrase: phrase && { 'pt-br': phrase, 'en-us': english || phrase, attribute_id: catchphraseAttribute, value: catchphraseValue },
  }
}
