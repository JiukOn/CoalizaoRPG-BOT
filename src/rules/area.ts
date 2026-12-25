import { getAttributeBonus } from './attributes.ts'
import { canMove, rollMovementDie, rollTest } from './effects.ts'
import type { Entity } from './entity.ts'
import { shortMovement } from './movement.ts'
import { isUnconscious } from './nearDeath.ts'
import { METERS_PER_SQUARE } from './pathfinding.ts'

interface Point {
  x: number
  y: number
}

export interface Area extends Point {
  shape: 'circle' | 'cone' | 'line'
  radiusPx: number
  angle?: number
}

const HALF_CONE = Math.PI / 4

export function distanceToLeave(area: Area, point: Point, gridSize: number): number {
  const dx = point.x - area.x
  const dy = point.y - area.y
  const distance = Math.hypot(dx, dy)
  const angle = area.angle ?? 0
  const along = Math.cos(angle) * dx + Math.sin(angle) * dy
  const aside = Math.abs(Math.cos(angle) * dy - Math.sin(angle) * dx)
  const exits = {
    circle: [area.radiusPx - distance],
    line: [gridSize / 2 - aside, along, area.radiusPx - along],
    cone: [area.radiusPx - distance, distance * Math.sin(HALF_CONE - Math.atan2(aside, along))],
  }[area.shape]
  return Math.round(Math.max(0, Math.min(...exits)) / gridSize * METERS_PER_SQUARE * 10) / 10
}

export function escapeArea(target: Entity, metersToLeave: number, attackTotal: number): { escaped: boolean; message: string } {
  if (isUnconscious(target) || !canMove(target)) return { escaped: false, message: 'Não consegue se mover e é atingido.' }
  const { roll } = rollMovementDie(target)
  const bonus = getAttributeBonus(target, 'dex')
  const meters = shortMovement(roll, bonus)
  const movement = `Movimento 1d4 = ${roll}, ${meters} m`
  if (meters < metersToLeave) return { escaped: false, message: `${movement}. Precisava de ${metersToLeave} m e é atingido.` }
  const test = rollTest(target, { attribute: 'dex' })
  const total = test.roll + bonus + test.modifier
  const escaped = total > attackTotal
  return { escaped, message: `${movement}. Esquiva ${total} contra ${attackTotal}, ${escaped ? 'escapou' : 'atingido'}.` }
}
