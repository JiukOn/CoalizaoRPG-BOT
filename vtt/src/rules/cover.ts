import { segmentsIntersect, type Wall } from './vision.ts'

interface Point {
  x: number
  y: number
}

export interface Cover {
  coverType: 'none' | 'half' | 'three_quarters' | 'total'
  label: string
  color: string
}

const NONE: Cover = { coverType: 'none', label: 'Sem Cobertura', color: '#9bbf74' }
const HALF: Cover = { coverType: 'half', label: 'Meia cobertura', color: '#dcb765' }
const LEVELS: Cover[] = [
  NONE,
  HALF,
  HALF,
  { coverType: 'three_quarters', label: 'Quase todo coberto', color: '#F97316' },
  { coverType: 'total', label: 'Cobertura total', color: '#e4573d' },
]
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const

export function calculateCover(attacker: Point, defender: Point, walls: Wall[], tokenSize: number): Cover {
  const solid = walls.filter(({ isDoor, doorState }) => !isDoor || doorState !== 'open')
  const hidden = CORNERS.filter(([sideX, sideY]) => {
    const corner = { x: defender.x + sideX * tokenSize / 2, y: defender.y + sideY * tokenSize / 2 }
    return solid.some(wall => segmentsIntersect(attacker.x, attacker.y, corner.x, corner.y, wall.x1, wall.y1, wall.x2, wall.y2))
  }).length
  return LEVELS[hidden] ?? NONE
}
