import { getI18nText } from '../../shared/utils/entityFormatting.js'

interface TendencyRecord {
  id: string
  name: unknown
}

const simplify = (text: unknown) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export function createTendencies(records: TendencyRecord[]) {
  const options = records
    .map(({ id, name }) => ({ id, name: getI18nText(name) as string }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const names = new Map(options.map(({ id, name }) => [id, name]))
  const ids = new Map([
    ...options.map(({ id, name }) => [simplify(name), id] as const),
    ['culinaria', 'cooking'],
    ['comercio', 'mercantilism'],
  ])

  return {
    options,
    list(value: unknown): string[] {
      const entries = value && typeof value === 'object' ? Object.values(value) : []
      return [...new Set(entries.filter(Boolean).map(entry => ids.get(simplify(entry)) ?? String(entry)))]
    },
    nameOf: (id: string) => names.get(id) || String(id),
  }
}

export type Tendencies = ReturnType<typeof createTendencies>
