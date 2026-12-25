const KIND_BY_TYPE = {
  hero: 'hero',
  character: 'hero',
  ally: 'hero',
  npc: 'npc',
  creature: 'creature',
  enemy: 'creature',
}

export const KIND_TABLES = {
  hero: 'characters',
  npc: 'npcs',
  creature: 'creatures',
  ability: 'abilities',
  item: 'items',
}

export function getEntityKind(entity) {
  if (!entity) return null
  const explicit = KIND_BY_TYPE[entity.entityType]
  if (explicit) return explicit
  if ('possibleBenefit' in entity || 'possibleHarm' in entity) return 'npc'
  if ('diet' in entity || 'coreSize' in entity || 'core' in entity) return 'creature'
  if (entity.classId || entity.speciesPrimary || entity.species || entity.tendencies) return 'hero'
  return null
}

export function isSameRecord(a, b) {
  if (!a || !b || a.id == null || b.id == null) return false
  return String(a.id) === String(b.id) && getEntityKind(a) === getEntityKind(b)
}
