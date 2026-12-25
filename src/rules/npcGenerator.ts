import { ATTRIBUTE_KEYS, calculateFinalValue, mapAttributes } from './attributes.ts'
import type { AttributeValues } from './attributes.ts'
import { getTotalPointsForLevel } from './level.ts'
import { pickOne, pickWeighted } from './random.ts'
import type { Random } from './random.ts'

export interface ClassOption {
  id: string
  name: string
  minLevel: number
  multipliers: AttributeValues
}

export interface NamedOption {
  id: string
  name: string
}

export interface ItemOption extends NamedOption {
  slot: 'Head' | 'Chest' | 'Legs' | 'Feet' | 'Right Hand'
  stats: Partial<AttributeValues>
  damage: string | null
}

export interface NpcCatalog {
  classes: ClassOption[]
  species: NamedOption[]
  personalities: NamedOption[]
  items: ItemOption[]
}

export interface NpcRequest {
  level: number
  classId?: string
  speciesId?: string
}

const FIRST_POINTS: AttributeValues = { vit: 4, dex: 1, crm: 1, frc: 1, int: 1, res: 1, pre: 1, enr: 1 }
const SLOTS: ItemOption['slot'][] = ['Head', 'Chest', 'Legs', 'Feet', 'Right Hand']

export function distributePoints(level: number, weights: AttributeValues, random: Random): AttributeValues {
  const attributes = { ...FIRST_POINTS }
  const spent = ATTRIBUTE_KEYS.reduce((sum, key) => sum + attributes[key], 0)
  const focus = mapAttributes(key => weights[key] ** 2)
  for (let left = getTotalPointsForLevel(level) - spent; left > 0; left -= 1) {
    attributes[pickWeighted(focus, random)] += 1
  }
  return attributes
}

function fitsLevel(item: ItemOption, level: number): boolean {
  if (item.slot !== 'Right Hand') return true
  const damage = /^1d4(?:\s*([+-])\s*(\d+))?$/.exec(item.damage ?? '')
  if (!damage) return false
  return damage[1] !== '+' || Number(damage[2]) <= level
}

export function generateNpc(catalog: NpcCatalog, request: NpcRequest, random: Random = Math.random) {
  const { level } = request
  const allowed = catalog.classes.filter(option => option.minLevel <= level)
  const chosenClass = allowed.find(option => option.id === request.classId) ?? pickOne(allowed, random)
  const species = catalog.species.find(option => option.id === request.speciesId) ?? pickOne(catalog.species, random)
  const personality = pickOne(catalog.personalities, random)
  if (!chosenClass || !species) throw new Error('Não há classe ou espécie no acervo para este nível.')

  const worn = SLOTS
    .map(slot => pickOne(catalog.items.filter(item => item.slot === slot && fitsLevel(item, level)), random))
    .filter(item => item !== undefined)
  const attributes = distributePoints(level, chosenClass.multipliers, random)
  const tempModifiers = mapAttributes(key => worn.reduce((sum, item) => sum + (item.stats[key] ?? 0), 0))
  const finalOf = (key: 'vit' | 'enr') =>
    Math.max(0, Math.floor(calculateFinalValue(attributes[key], chosenClass.multipliers[key], tempModifiers[key])))
  const maxHp = Math.max(1, finalOf('vit'))
  const maxEnr = finalOf('enr')
  const weapon = worn.find(item => item.slot === 'Right Hand')

  return {
    entityType: 'npc',
    type: 'Neutro',
    name: `${chosenClass.name} (${species.name})`,
    level,
    classId: chosenClass.id,
    species: species.id,
    personality: personality?.id ?? '',
    attributes,
    multipliers: { ...chosenClass.multipliers },
    tempModifiers,
    equipment: Object.fromEntries(worn.map(item => [item.slot, item.id])),
    hp: maxHp,
    maxHp,
    enr: maxEnr,
    maxEnr,
    ...(weapon?.damage ? { weaponDamage: weapon.damage } : {}),
  }
}

export type GeneratedNpc = ReturnType<typeof generateNpc>
