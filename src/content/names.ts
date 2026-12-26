import { CLASS_DATA } from '@data/classes/index.ts'
import { BASE_PERSONALITIES } from '@data/personalities/index.ts'
import { BASE_SPECIES } from '@data/species/index.ts'
import type { ContentRecord } from '@data/record.ts'
import { getI18nText } from '../rules/text.ts'

function nameFinder(records: ContentRecord[]) {
  const names = new Map<unknown, string>(records.map(({ id, name }) => [id, getI18nText(name)]))
  const nameOf = (value: unknown) => names.get(value) || getI18nText(value)
  return (value: unknown) => (Array.isArray(value) ? value.map(nameOf).filter(Boolean).join(', ') : nameOf(value))
}

export const getClassName = nameFinder(CLASS_DATA)
export const getSpeciesName = nameFinder(BASE_SPECIES)
export const getPersonalityName = nameFinder(BASE_PERSONALITIES)
