import { MAP_HEIGHT, MAP_WIDTH, segmentsIntersect } from './vision.ts'
import type { Grid, Wall } from './vision.ts'

export const METERS_PER_SQUARE = 1.5

export interface Point {
  x: number
  y: number
}

export interface Route {
  found: boolean
  path: Point[]
  squares: number
  distanceMeters: number
}

interface Step {
  col: number
  row: number
  cost: number
  estimate: number
  previous: Step | null
}

const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const
const EDGE = 0.01

function blocksPassage(wall: Wall, from: Point, to: Point): boolean {
  if (wall.isDoor && wall.doorState === 'open') return false
  const dx = (wall.x2 - wall.x1) * EDGE
  const dy = (wall.y2 - wall.y1) * EDGE
  return segmentsIntersect(from.x, from.y, to.x, to.y, wall.x1 - dx, wall.y1 - dy, wall.x2 + dx, wall.y2 + dy)
}

function insertByEstimate(queue: Step[], step: Step) {
  let low = 0
  let high = queue.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (queue[middle]!.estimate > step.estimate) low = middle + 1
    else high = middle
  }
  queue.splice(low, 0, step)
}

export function findRoute(from: Point, to: Point, grid: Grid, walls: Wall[] = []): Route {
  const { size, offsetX = 0, offsetY = 0 } = grid
  const cellOf = ({ x, y }: Point) => [Math.floor((x - offsetX) / size), Math.floor((y - offsetY) / size)] as const
  const centerOf = (col: number, row: number): Point => ({ x: (col + 0.5) * size + offsetX, y: (row + 0.5) * size + offsetY })
  const [startCol, startRow] = cellOf(from)
  const [endCol, endRow] = cellOf(to)
  if (startCol === endCol && startRow === endRow) return { found: true, path: [from], squares: 0, distanceMeters: 0 }

  const remaining = (col: number, row: number) => {
    const dx = Math.abs(col - endCol)
    const dy = Math.abs(row - endRow)
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)
  }
  const columns = Math.floor(MAP_WIDTH / size)
  const rows = Math.floor(MAP_HEIGHT / size)
  const best = new Map<string, number>([[`${startCol},${startRow}`, 0]])
  const queue: Step[] = [{ col: startCol, row: startRow, cost: 0, estimate: remaining(startCol, startRow), previous: null }]

  while (queue.length) {
    const step = queue.pop()!
    if (step.col === endCol && step.row === endRow) {
      const path: Point[] = []
      for (let at: Step | null = step; at; at = at.previous) path.unshift(centerOf(at.col, at.row))
      const squares = path.length - 1
      return { found: true, path, squares, distanceMeters: squares * METERS_PER_SQUARE }
    }
    if (step.cost > best.get(`${step.col},${step.row}`)!) continue
    const here = centerOf(step.col, step.row)
    for (const [dx, dy] of DIRECTIONS) {
      const col = step.col + dx
      const row = step.row + dy
      if (col < 0 || row < 0 || col >= columns || row >= rows) continue
      const cost = step.cost + Math.hypot(dx, dy)
      if (cost >= (best.get(`${col},${row}`) ?? Infinity)) continue
      const next = centerOf(col, row)
      if (walls.some(wall => blocksPassage(wall, here, next))) continue
      best.set(`${col},${row}`, cost)
      insertByEstimate(queue, { col, row, cost, estimate: cost + remaining(col, row), previous: step })
    }
  }
  return { found: false, path: [], squares: 0, distanceMeters: 0 }
}
