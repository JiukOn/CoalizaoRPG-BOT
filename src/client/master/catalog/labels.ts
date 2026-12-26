import AMBIENTS from '@data/ambients/index.js'
import ELEMENTS from '@data/elements/index.js'
import { getI18nText } from '@shared/utils/entityFormatting.js'

interface Named {
  id: string
  name: unknown
}

const LOCATION_FILES = import.meta.glob<Named>('../../../../database/infodata/locations/*.json', { eager: true, import: 'default' })

const AMBIENT_NAMES = new Map((AMBIENTS as Named[]).map(place => [toKey(humanize(place.name)), getI18nText(place.name)]))
const LOCATIONS = new Map([
  ['exile_wall', 'Muralha do Exílio'],
  ...[...(AMBIENTS as Named[]), ...Object.values(LOCATION_FILES)].map((place): [string, string] => {
    const name = humanize(place.name)
    return [place.id, AMBIENT_NAMES.get(toKey(name)) ?? name]
  }),
])
export const PLACE_OPTIONS = [...LOCATIONS].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
const ELEMENT_NAMES = new Map((ELEMENTS as Named[]).map(element => [element.id, getI18nText(element.name)]))

const SIZES: Record<string, string> = {
  tiny: 'Minúsculo', small: 'Pequeno', medium: 'Médio', large: 'Grande', huge: 'Enorme', colossal: 'Colossal', world: 'Mundial',
  minusculo: 'Minúsculo', pequeno: 'Pequeno', medio: 'Médio', grande: 'Grande', enorme: 'Enorme', mundial: 'Mundial',
}

const DIETS: Record<string, string> = {
  onivoro: 'Onívoro', herbivoro: 'Herbívoro', carnivoro: 'Carnívoro', energivoro: 'Energívoro', minerivoro: 'Minerívoro',
}

export const SIZE_ORDER = ['Minúsculo', 'Pequeno', 'Médio', 'Grande', 'Enorme', 'Colossal', 'Mundial']

export const ELEMENT_GLYPHS: Record<string, string> = {
  fire: 'fogo', water: 'agua', earth: 'terra', ice: 'gelo', lightning: 'raio', void: 'vazio', wood: 'madeira',
}

export function toKey(value: unknown): string {
  return getI18nText(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

export function humanize(value: unknown): string {
  const text = getI18nText(value).replace(/_/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function getSizeName(value: unknown): string {
  return SIZES[toKey(value)] ?? humanize(value)
}

export function getDietName(value: unknown): string {
  return DIETS[toKey(value)] ?? humanize(value)
}

export function getElementName(value: unknown): string {
  return ELEMENT_NAMES.get(getI18nText(value)) ?? humanize(value)
}

export function getPlaceName(value: unknown): string {
  const id = getI18nText(value)
  if (!id || id === 'unknown') return 'Paradeiro desconhecido'
  return LOCATIONS.get(id) ?? humanize(id)
}

export function matchesText(query: string, ...values: unknown[]): boolean {
  const wanted = toKey(query)
  return !wanted || values.some(value => toKey(value).includes(wanted))
}

export function joinText(...values: unknown[]): string {
  return values.map(value => getI18nText(value)).filter(Boolean).join(', ')
}
