import { BASE_TENDENCIES } from '@data/tendencies/index.js'
import { getI18nText } from './entityFormatting.js'

const simplify = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export const TENDENCY_OPTIONS = BASE_TENDENCIES
  .map(({ id, name }) => ({ id, name: getI18nText(name) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))

const NAMES = new Map(TENDENCY_OPTIONS.map(({ id, name }) => [id, name]))
const IDS = new Map([
  ...TENDENCY_OPTIONS.map(({ id, name }) => [simplify(name), id]),
  ['culinaria', 'cooking'],
  ['comercio', 'mercantilism'],
])

export function toTendencyList(value) {
  const entries = value && typeof value === 'object' ? Object.values(value) : []
  return [...new Set(entries.filter(Boolean).map(entry => IDS.get(simplify(entry)) || entry))]
}

export function getTendencyName(id) {
  return NAMES.get(id) || String(id)
}
