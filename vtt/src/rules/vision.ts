export const MAP_WIDTH = 3000
export const MAP_HEIGHT = 3000

const CONE_HALF_ANGLE = Math.PI / 3
const CONE_REACH = 1.2
const DEFAULT_LIGHT_COLOR = '#dcb765'

export interface Grid {
  size: number
  offsetX?: number
  offsetY?: number
}

export interface Wall {
  x1: number
  y1: number
  x2: number
  y2: number
  isDoor?: boolean
  doorState?: string
  isWindow?: boolean
  wallType?: string
  isOneWay?: boolean
}

export interface Light {
  x: number
  y: number
  radius?: number
  color?: string
  intensity?: number
}

export interface LitCell {
  intensity: number
  color: string
  distance: number
}

export interface Token {
  mapX?: number | null
  mapY?: number | null
  visionRadius?: number | null
  visionCone?: boolean | null
  visionAngle?: number | null
  lightRadius?: number | null
  lightColor?: string | null
}

export interface VisionMap {
  gridConfig?: Grid | null
  wallSegments?: Wall[] | null
  lightSources?: Light[] | null
  revealedCells?: Iterable<string> | null
  fogEnabled?: boolean
}

export function segmentsIntersect(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const d1x = bx - ax
  const d1y = by - ay
  const d2x = dx - cx
  const d2y = dy - cy
  const cross = d1x * d2y - d1y * d2x
  if (Math.abs(cross) < 1e-9) return false
  const t = ((cx - ax) * d2y - (cy - ay) * d2x) / cross
  const u = ((cx - ax) * d1y - (cy - ay) * d1x) / cross
  return t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999
}

function isOnHighGround(wall: Wall, x: number, y: number): boolean {
  if (!wall.isOneWay && wall.wallType !== 'cliff') return false
  return (wall.x2 - wall.x1) * (y - wall.y1) - (wall.y2 - wall.y1) * (x - wall.x1) > 0
}

export function isBlockedByWall(ox: number, oy: number, tx: number, ty: number, walls: Wall[] = []): boolean {
  return walls.some(wall => {
    if (wall.isDoor && wall.doorState === 'open') return false
    if (wall.isWindow || wall.wallType === 'window') return false
    return segmentsIntersect(ox, oy, tx, ty, wall.x1, wall.y1, wall.x2, wall.y2) && !isOnHighGround(wall, ox, oy)
  })
}

export function cellAt(x: number, y: number, { size, offsetX = 0, offsetY = 0 }: Grid): string {
  return `${Math.floor((x - offsetX) / size)},${Math.floor((y - offsetY) / size)}`
}

function cellCenter(col: number, row: number, { size, offsetX = 0, offsetY = 0 }: Grid): [number, number] {
  return [col * size + offsetX + size / 2, row * size + offsetY + size / 2]
}

export function computeVisionCells(token: Token, grid: Grid, walls: Wall[] = [], wanted?: Set<string>): Set<string> {
  const cells = new Set<string>()
  const radius = token.visionRadius
  if (!radius || radius <= 0) return cells

  const { size, offsetX = 0, offsetY = 0 } = grid
  const x = token.mapX ?? 0
  const y = token.mapY ?? 0
  const reach = radius * size
  const coneDirection = token.visionCone && token.visionAngle != null ? (token.visionAngle * Math.PI) / 180 : null
  const centerCol = Math.floor((x - offsetX) / size)
  const centerRow = Math.floor((y - offsetY) / size)
  const span = Math.ceil(radius * (coneDirection == null ? 1 : CONE_REACH)) + 1

  for (let col = centerCol - span; col <= centerCol + span; col++) {
    for (let row = centerRow - span; row <= centerRow + span; row++) {
      if (col < 0 || row < 0 || col * size >= MAP_WIDTH || row * size >= MAP_HEIGHT) continue
      if (wanted && !wanted.has(`${col},${row}`)) continue
      const [cx, cy] = cellCenter(col, row, grid)
      const distance = Math.hypot(cx - x, cy - y)
      let inRange = distance <= reach
      if (!inRange && coneDirection != null && distance <= reach * CONE_REACH) {
        const gap = Math.abs(Math.atan2(cy - y, cx - x) - coneDirection) % (2 * Math.PI)
        inRange = Math.min(gap, 2 * Math.PI - gap) <= CONE_HALF_ANGLE
      }
      if (inRange && !isBlockedByWall(x, y, cx, cy, walls)) cells.add(`${col},${row}`)
    }
  }
  return cells
}

export function computeLitCells(lights: Light[], grid: Grid, walls: Wall[] = [], wanted?: Set<string>): Map<string, LitCell> {
  const lit = new Map<string, LitCell>()
  const { size, offsetX = 0, offsetY = 0 } = grid
  for (const light of lights) {
    const radius = Math.max(1, light.radius || 4)
    const centerCol = Math.floor((light.x - offsetX) / size)
    const centerRow = Math.floor((light.y - offsetY) / size)
    for (let dy = -Math.floor(radius); dy <= radius; dy++) {
      for (let dx = -Math.floor(radius); dx <= radius; dx++) {
        const distance = Math.hypot(dx, dy)
        const col = centerCol + dx
        const row = centerRow + dy
        if (distance > radius || col < 0 || row < 0) continue
        const key = `${col},${row}`
        if (wanted && !wanted.has(key)) continue
        const [cx, cy] = cellCenter(col, row, grid)
        if (isBlockedByWall(light.x, light.y, cx, cy, walls)) continue
        const intensity = Math.min(1, (1 - distance / radius) * (light.intensity ?? 1))
        const current = lit.get(key)
        if (!current || current.intensity < intensity) {
          lit.set(key, { intensity, color: light.color || DEFAULT_LIGHT_COLOR, distance })
        }
      }
    }
  }
  return lit
}

export function litCellsOnMap(map: VisionMap | null | undefined, tokens: Token[], wanted?: Set<string>): Map<string, LitCell> {
  if (!map?.gridConfig) return new Map()
  const lights = [...(map.lightSources || [])]
  for (const token of tokens) {
    if (!token.lightRadius || token.lightRadius <= 0) continue
    lights.push({ x: token.mapX ?? 0, y: token.mapY ?? 0, radius: token.lightRadius, color: token.lightColor || DEFAULT_LIGHT_COLOR })
  }
  return computeLitCells(lights, map.gridConfig, map.wallSegments || [], wanted)
}

export function computeSight(viewer: Token | null | undefined, map: VisionMap | null | undefined, litCells: Map<string, LitCell>, wanted?: Set<string>): Set<string> {
  if (!viewer || !map?.gridConfig) return new Set()
  const grid = map.gridConfig
  const walls = map.wallSegments || []
  const sight = computeVisionCells(viewer, grid, walls, wanted)
  const x = viewer.mapX ?? 0
  const y = viewer.mapY ?? 0
  for (const key of litCells.keys()) {
    if (sight.has(key)) continue
    const [col = 0, row = 0] = key.split(',').map(Number)
    const [cx, cy] = cellCenter(col, row, grid)
    if (!isBlockedByWall(x, y, cx, cy, walls)) sight.add(key)
  }
  return sight
}

export function isTokenVisible(token: Token, map: VisionMap | null | undefined, sight: Set<string>, revealed: Set<string>): boolean {
  if (!map?.fogEnabled || !map.gridConfig) return true
  const cell = cellAt(token.mapX ?? 0, token.mapY ?? 0, map.gridConfig)
  return sight.has(cell) || revealed.has(cell)
}
