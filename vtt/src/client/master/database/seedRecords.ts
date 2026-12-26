import type { ContentRecord } from '@data/record.ts'
import { ATTRIBUTE_KEYS, getMaxHp, mapAttributes, type AttributeValues } from '../../../rules/attributes.ts'

type Stats = Record<string, number | undefined>

const readStat = (stats: Stats | undefined, key: string) => stats?.[key.toUpperCase()]

function toAttributes(stats: Stats = {}): AttributeValues {
  return mapAttributes(key => readStat(stats, key) ?? 0)
}

export function toHero({ id, name, stats, ...hero }: ContentRecord) {
  const { stats_base: base, multipliers: byClass, stats_add: added, stats_remove: removed } = stats as Record<string, Stats | undefined>
  const attributes = toAttributes(base)
  const multipliers = mapAttributes(key => readStat(byClass, key) ?? 1)
  const tempModifiers = mapAttributes(key => (readStat(added, key) ?? 0) - (key === 'vit' ? 0 : readStat(removed, key) ?? 0))
  return {
    id,
    name,
    classId: hero.classId || '',
    species: hero.species1 || '',
    species2: hero.species2 || '',
    level: hero.level || 1,
    xp: hero.xp || 0,
    age: hero.age || 0,
    ouris: hero.ouris || 0,
    attributes,
    multipliers,
    tempModifiers,
    hp: Math.max(0, getMaxHp({ entityType: 'hero', attributes, multipliers, tempModifiers }) - (removed?.VIT ?? 0)),
    aura: hero.auraId || '',
    personality: hero.personalityId || '',
    tendencies: Object.values(hero.tendencies ?? {}).filter(Boolean),
    catchphrase: hero.catchphrase || '',
    history: hero.history || '',
    avatar: hero.avatar || '',
    abilities: hero.abilities || {},
    equipment: hero.equipment || {},
    inventory: hero.inventory || {},
    isCustom: 0,
    type: 'hero',
    campaignId: 'coalizao',
  }
}

export function toCreature(creature: ContentRecord) {
  const { id, name } = creature
  return {
    id,
    name,
    description: creature.description || '',
    element: creature.element || '',
    size: creature.size || '',
    coreSize: creature.coreSize || '',
    diet: creature.diet || '',
    imagePath: creature.imagePath || '',
    level: creature.level || 1,
    ...toAttributes(creature.attributes as Stats | undefined),
    abilities: creature.abilities || {},
    equipment: creature.equipment || {},
    drops: creature.drops || {},
    isCustom: 0,
  }
}

export function toNpc(npc: ContentRecord) {
  const { id, name } = npc
  return {
    id,
    name,
    description: npc.description || '',
    age: npc.age || 0,
    level: npc.level || 1,
    classId: npc.classId || '',
    species: npc.species1 || '',
    location: npc.locationId || '',
    type: npc.type || 'Neutro',
    personality: npc.personalityId || '',
    possibleBenefit: npc.possibleBenefit || '',
    possibleHarm: npc.possibleHarm || '',
    avatar: npc.avatar || '',
    ouris: npc.ouris || 0,
    species2: npc.species2 || '',
    auraId: npc.auraId || '',
    abilities: npc.abilities || {},
    equipment: npc.equipment || {},
    inventory: npc.inventory || {},
    ...toAttributes((npc.stats as { attributes?: Stats } | undefined)?.attributes),
    isCustom: 0,
  }
}

export function repairOldRecord(record: Record<string, unknown>, seed: Record<string, unknown>, hasBaseline: boolean) {
  const own = record.multipliers as AttributeValues | undefined
  const official = seed.multipliers as AttributeValues | undefined
  const zeroed = hasBaseline || !own || !official ? [] : ATTRIBUTE_KEYS.filter(key => official[key] === 0 && own[key] === 1)
  return {
    ...(!record.tempModifiers && seed.tempModifiers ? { tempModifiers: seed.tempModifiers } : {}),
    ...(zeroed.length > 0 ? { multipliers: { ...own, ...Object.fromEntries(zeroed.map(key => [key, 0])) } } : {}),
  }
}
