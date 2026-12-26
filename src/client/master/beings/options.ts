import { CLASS_DATA } from '@data/classes/index.js'
import { BASE_PERSONALITIES } from '@data/personalities/index.js'
import { BASE_SPECIES } from '@data/species/index.js'
import { getI18nText } from '@shared/utils/entityFormatting.js'
import type { GameClass } from '../../../rules/evolution.ts'

export interface Option {
  id: string
  name: string
}

const byName = (a: Option, b: Option) => a.name.localeCompare(b.name, 'pt-BR')

const toOptions = (records: { id: string, name: unknown }[]): Option[] => records.map(({ id, name }) => ({ id, name: getI18nText(name) }))

export const CLASSES = CLASS_DATA as (GameClass & { lockEnr?: boolean })[]
export const CLASS_OPTIONS = toOptions(CLASSES).sort(byName)
export const PERSONALITY_OPTIONS = toOptions(BASE_PERSONALITIES)
export const SPECIES_OPTIONS = toOptions(BASE_SPECIES)

const PRIMARY = ['human', 'elf', 'dwarf', 'giant', 'kobold', 'goblin', 'yomunkai', 'demon', 'angel']
const MIXED = [...PRIMARY.filter(id => id !== 'angel'), 'plant', 'gran', 'monster', 'bom']

export const PURE_SPECIES = 'angel'

const pick = (ids: string[], current: string) => {
  const wanted = current && !ids.includes(current) ? [...ids, current] : ids
  return wanted.map(id => SPECIES_OPTIONS.find(option => option.id === id) ?? { id, name: id })
}

export const getPrimarySpecies = (current: string) => pick(PRIMARY, current)
export const getMixedSpecies = (primary: string, current: string) => pick(MIXED.filter(id => id !== primary), current)

export function toSpeciesId(value: unknown): string {
  const text = getI18nText(value)
  return SPECIES_OPTIONS.find(({ id, name }) => id === text || name === text)?.id ?? text
}
