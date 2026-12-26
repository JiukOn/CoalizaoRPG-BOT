import { getAttributeBonus, getCurrentHp } from './attributes.ts'
import { ATTACK_TYPES, getDefense, getWeaponDamage, parseDamageFormula, type AttackType } from './combat.ts'
import { getEntityKind, type Entity } from './entity.ts'

export type ThreatLevel = 'trivial' | 'moderate' | 'challenging' | 'deadly'

export interface Threat {
  level: ThreatLevel | null
  label: string
}

export const THREAT_LABELS: Record<ThreatLevel, string> = { trivial: 'Trivial', moderate: 'Moderado', challenging: 'Desafiador', deadly: 'Mortal' }

const LIMITS: [number, ThreatLevel][] = [[0.35, 'trivial'], [0.7, 'moderate'], [1.1, 'challenging']]
const UNARMED = { count: 1, faces: 4, modifier: 0 }
const PHYSICAL: AttackType[] = ['melee', 'ranged']

function expectDamage(attacker: Entity, target: Entity): number {
  const { count, faces, modifier } = parseDamageFormula(getWeaponDamage(attacker)) ?? UNARMED
  return Math.max(...PHYSICAL.map(type => {
    const bonus = getAttributeBonus(attacker, ATTACK_TYPES[type].attackAttr)
    const defense = getDefense(target, type)
    const chance = Math.min(19, Math.max(1, 21 + bonus - defense)) / 20
    return chance * Math.max(0, count * (faces + 1) / 2 + modifier + bonus - defense)
  }))
}

function expectRound(side: Entity[], targets: Entity[]): number {
  return side.reduce((sum, attacker) => sum + targets.reduce((total, target) => total + expectDamage(attacker, target), 0) / targets.length, 0)
}

const totalHp = (side: Entity[]) => side.reduce((sum, entity) => sum + getCurrentHp(entity), 0)

export function estimateThreat(entities: Entity[]): Threat {
  const standing = entities.filter(entity => getCurrentHp(entity) > 0)
  const heroes = standing.filter(entity => getEntityKind(entity) === 'hero')
  const enemies = standing.filter(entity => getEntityKind(entity) !== 'hero')
  if (heroes.length === 0) return { level: null, label: 'Sem heróis de pé' }
  if (enemies.length === 0) return { level: null, label: 'Sem inimigos' }
  const danger = expectRound(enemies, heroes) * totalHp(enemies)
  const strength = expectRound(heroes, enemies) * totalHp(heroes)
  const level = danger === 0 ? 'trivial' : LIMITS.find(([limit]) => danger <= strength * limit)?.[1] ?? 'deadly'
  return { level, label: THREAT_LABELS[level] }
}
