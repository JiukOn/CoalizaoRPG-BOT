import CLASS_DATA from '@data/classes/index.js'
import SPECIES_DATA from '@data/species/index.js'
import PERSONALITY_DATA from '@data/personalities/index.js'
import { getI18nText } from './entityFormatting.js'

function nameFinder(records) {
  const names = new Map(records.map(r => [r.id, getI18nText(r.name)]))
  return (value) => {
    if (Array.isArray(value)) return value.map(v => names.get(v) || getI18nText(v)).filter(Boolean).join(', ')
    return names.get(value) || getI18nText(value)
  }
}

export const getClassName = nameFinder(CLASS_DATA)
export const getSpeciesName = nameFinder(SPECIES_DATA)
export const getPersonalityName = nameFinder(PERSONALITY_DATA)
