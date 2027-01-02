import { BASE_DOMAINS } from '@data/ambients/index.ts'
import { getI18nText } from '../../../rules/text.ts'

export const WEATHERS = [
  { id: 'none', label: 'Céu limpo', icon: 'sol' },
  { id: 'rain', label: 'Chuva', icon: 'chuva' },
  { id: 'acid_rain', label: 'Chuva ácida', icon: 'frasco' },
  { id: 'snow', label: 'Neve', icon: 'gelo' },
  { id: 'embers', label: 'Brasas', icon: 'fogo' },
  { id: 'fog', label: 'Neblina', icon: 'neblina' },
]

const ECOSYSTEM = 'Ecossistema'

export const BIOMES = BASE_DOMAINS
  .filter(({ type }) => getI18nText(type) === ECOSYSTEM)
  .map(({ id, name }) => ({ id, name: getI18nText(name) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
