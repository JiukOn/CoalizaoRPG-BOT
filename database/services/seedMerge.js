export function applyIdAliases(record, aliases) {
  const replace = (value, map) => {
    if (typeof value === 'string') return Object.hasOwn(map, value) ? map[value] : value
    if (Array.isArray(value)) return value.map(item => replace(item, map))
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item, map)]))
    }
    return value
  }
  const next = { ...record }
  if (record.abilities) next.abilities = replace(record.abilities, aliases.skills)
  if (record.equipment) next.equipment = replace(record.equipment, aliases.items)
  if (record.inventory) next.inventory = replace(record.inventory, aliases.items)
  if (record.classId) next.classId = replace(record.classId, aliases.classes || {})
  return next
}

function abilityIds(abilities) {
  if (!abilities || typeof abilities !== 'object' || Array.isArray(abilities)) return []
  return [
    abilities.legacy,
    ...Object.values(abilities.active || {}),
    ...Object.values(abilities.passive || {}),
    abilities.myth,
  ].filter(Boolean).sort()
}

export function adoptAbilitySlots(record, seed) {
  const own = abilityIds(record.abilities)
  if (!seed || !own.length || own.join() !== abilityIds(seed.abilities).join()) return record
  return { ...record, abilities: seed.abilities }
}

function isUntouched(record, baseline) {
  return Object.entries(baseline).every(([key, value]) => JSON.stringify(record[key]) === JSON.stringify(value))
    && Object.keys(record).every(key => key in baseline)
}

export function mergeSeed({ existing, incoming, baseline, keepWithoutBaseline = false }) {
  const current = new Map(existing.map(record => [String(record.id), record]))
  const put = []
  const remove = []

  for (const record of incoming) {
    const key = String(record.id)
    const stored = current.get(key)
    const previous = baseline?.[key]
    if (!stored) {
      if (!previous) put.push(record)
      continue
    }
    const untouched = previous
      ? isUntouched(stored, previous)
      : !stored.isCustom && !keepWithoutBaseline
    if (untouched) put.push(record)
  }

  const incomingIds = new Set(incoming.map(record => String(record.id)))
  for (const record of existing) {
    const key = String(record.id)
    if (incomingIds.has(key) || record.isCustom) continue
    const previous = baseline?.[key]
    if (previous ? isUntouched(record, previous) : !keepWithoutBaseline) remove.push(record.id)
  }

  return { put, remove }
}

export function toBaseline(records) {
  return Object.fromEntries(records.map(record => [String(record.id), JSON.parse(JSON.stringify(record))]))
}
