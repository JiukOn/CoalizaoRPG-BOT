export interface SeedRecord {
  id: string | number
  isCustom?: unknown
  [key: string]: unknown
}

export type Baseline = Record<string, SeedRecord>

export interface Aliases {
  skills: Record<string, string>
  items: Record<string, string>
  classes: Record<string, string>
}

interface Merge {
  existing: SeedRecord[]
  incoming: SeedRecord[]
  baseline?: Baseline
  keepWithoutBaseline?: boolean
}

interface AbilitySlots {
  legacy?: string
  myth?: string
  active?: Record<string, string>
  passive?: Record<string, string>
}

const isSlots = (value: unknown): value is object => typeof value === 'object' && value !== null && !Array.isArray(value)

function renameIds(value: unknown, names: Record<string, string>): unknown {
  if (typeof value === 'string') return Object.hasOwn(names, value) ? names[value] : value
  if (Array.isArray(value)) return value.map(item => renameIds(item, names))
  if (isSlots(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, renameIds(item, names)]))
  return value
}

export function applyIdAliases<T extends SeedRecord>(record: T, { skills, items, classes }: Aliases): T {
  const { abilities, equipment, inventory, classId } = record
  return {
    ...record,
    ...(abilities ? { abilities: renameIds(abilities, skills) } : {}),
    ...(equipment ? { equipment: renameIds(equipment, items) } : {}),
    ...(inventory ? { inventory: renameIds(inventory, items) } : {}),
    ...(classId ? { classId: renameIds(classId, classes) } : {}),
  }
}

function listAbilityIds(abilities: unknown): string {
  if (!isSlots(abilities)) return ''
  const { legacy, myth, active = {}, passive = {} } = abilities as AbilitySlots
  return [legacy, ...Object.values(active), ...Object.values(passive), myth].filter(Boolean).sort().join()
}

export function adoptAbilitySlots(record: SeedRecord, seed: SeedRecord | undefined): SeedRecord {
  const own = listAbilityIds(record.abilities)
  return seed && own && own === listAbilityIds(seed.abilities) ? { ...record, abilities: seed.abilities } : record
}

function isUntouched(record: SeedRecord, baseline: SeedRecord): boolean {
  return Object.entries(baseline).every(([key, value]) => JSON.stringify(record[key]) === JSON.stringify(value))
    && Object.keys(record).every(key => key in baseline)
}

export function mergeSeed({ existing, incoming, baseline = {}, keepWithoutBaseline = false }: Merge) {
  const stored = new Map(existing.map(record => [String(record.id), record]))
  const incomingIds = new Set(incoming.map(({ id }) => String(id)))

  const canReplace = (record: SeedRecord) => {
    const previous = baseline[String(record.id)]
    return previous ? isUntouched(record, previous) : !record.isCustom && !keepWithoutBaseline
  }

  return {
    put: incoming.filter(({ id }) => {
      const current = stored.get(String(id))
      return current ? canReplace(current) : !baseline[String(id)]
    }),
    remove: existing.filter(record => !incomingIds.has(String(record.id)) && !record.isCustom && canReplace(record)).map(({ id }) => id),
  }
}

export function toBaseline(records: SeedRecord[]): Baseline {
  return Object.fromEntries(records.map(record => [String(record.id), JSON.parse(JSON.stringify(record))]))
}
