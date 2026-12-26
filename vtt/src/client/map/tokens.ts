import type { Entity } from '../../rules/entity.ts'
import { tokenScale } from '../../rules/size.ts'
import type { Grid, Token } from '../../rules/vision.ts'
import type { Point } from './view.ts'

export const placeOf = ({ mapX, mapY }: Token): Point => ({ x: mapX ?? 0, y: mapY ?? 0 })

export function isOverToken(point: Point, token: Token & Entity, gridSize: number): boolean {
  const place = placeOf(token)
  const reach = gridSize / 2 * tokenScale(token.size)
  return Math.abs(point.x - place.x) <= reach && Math.abs(point.y - place.y) <= reach
}

export function snapToGrid({ x, y }: Point, { size, offsetX = 0, offsetY = 0 }: Grid): Point {
  const column = Math.floor((x - offsetX) / size)
  const row = Math.floor((y - offsetY) / size)
  return { x: (column + 0.5) * size + offsetX, y: (row + 0.5) * size + offsetY }
}
