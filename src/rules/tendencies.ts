import { getI18nText, simplify } from './text.ts'

interface TendencyRecord {
  id: string
  name: unknown
}

export function createTendencies(records: TendencyRecord[]) {
  const options = records
    .map(({ id, name }) => ({ id, name: getI18nText(name) }))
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
