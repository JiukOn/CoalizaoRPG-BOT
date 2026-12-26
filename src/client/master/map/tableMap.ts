import { MAP_HEIGHT, MAP_WIDTH, cellAt, type Grid } from '../../../rules/vision.ts'
import type { Dungeon } from '../../../rules/dungeon.ts'
import type { DrawnPath, DrawnWall } from '../../map/drawings.ts'
import { getMarkerType } from '../../map/markers.ts'
import type { Point } from '../../map/view.ts'

export interface MapGrid extends Grid {
  offsetX: number
  offsetY: number
  show: boolean
  color: string
  opacity: number
  lineWidth: number
}

export interface MapLabel extends Point {
  text: string
  color?: string
  fontSize?: number
}

export interface MapMarker extends Point {
  id: string
  type: string
  title: string
  description?: string
  dc?: number | null
  revealed?: boolean
  fromDungeon?: boolean
}

interface MapContent {
  id: number
  name: string
  imageData: string | null
  gridConfig: MapGrid
  drawPaths: DrawnPath[]
  wallSegments: DrawnWall[]
  textLabels: MapLabel[]
  markers: MapMarker[]
  fogEnabled: boolean
  weather: string
}

export interface TableMap extends MapContent {
  revealedCells: Set<string>
}

export interface StoredMap extends MapContent {
  revealedCells: string[]
}

const NEXT_DOOR: Record<string, string> = { closed: 'open', open: 'locked', locked: 'closed' }
const EIGHTH_TURN = Math.PI / 4
const DOOR_REACH = 20
const ERASER_REACH = 14
const LABEL_REACH = { x: 40, y: 14 }
const MARKER_REACH = 20
const TOKENS_PER_ROW = 8

export function emptyMap(name: string): Omit<StoredMap, 'id'> {
  return {
    name,
    imageData: null,
    gridConfig: { show: true, size: 50, color: '#efe6d4', opacity: 0.16, lineWidth: 1, offsetX: 0, offsetY: 0 },
    drawPaths: [],
    wallSegments: [],
    textLabels: [],
    markers: [],
    revealedCells: [],
    fogEnabled: false,
    weather: 'none',
  }
}

export function openMap(record: Partial<StoredMap> & { id: number }): TableMap {
  const blank = emptyMap('Mapa')
  return { ...blank, ...record, gridConfig: { ...blank.gridConfig, ...record.gridConfig }, revealedCells: new Set(record.revealedCells) }
}

export const storeMap = (map: TableMap): StoredMap => ({ ...map, revealedCells: [...map.revealedCells] })

export function firstSpot(index: number, size: number): Point {
  return {
    x: 120 + (index % TOKENS_PER_ROW) * (size + 8) + size / 2,
    y: 120 + Math.floor(index / TOKENS_PER_ROW) * (size + 8) + size / 2,
  }
}

export function straighten(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const angle = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / EIGHTH_TURN) * EIGHTH_TURN
  return { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length }
}

function distanceToSegment({ x, y }: Point, from: Point, to: Point): number {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const length = dx * dx + dy * dy
  const share = length ? Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / length)) : 0
  return Math.hypot(x - from.x - share * dx, y - from.y - share * dy)
}

const isOnWall = (point: Point, { x1, y1, x2, y2 }: DrawnWall) => distanceToSegment(point, { x: x1, y: y1 }, { x: x2, y: y2 }) <= ERASER_REACH
const isOnPath = (point: Point, { points = [], size = 4 }: DrawnPath) => (
  points.some((to, index) => distanceToSegment(point, points[index - 1] ?? to, to) <= ERASER_REACH + size / 2)
)
const isOnLabel = (point: Point, label: MapLabel) => Math.abs(point.x - label.x) <= LABEL_REACH.x && Math.abs(point.y - label.y) <= LABEL_REACH.y
const isOnMarker = (point: Point, marker: MapMarker) => Math.hypot(point.x - marker.x, point.y - marker.y) <= MARKER_REACH

export const findLabel = (labels: MapLabel[], point: Point) => labels.findLastIndex(label => isOnLabel(point, label))
export const findMarker = (markers: MapMarker[], point: Point) => markers.findLast(marker => isOnMarker(point, marker))

function without<T>(list: T[], isGone: (item: T) => boolean): T[] {
  return list.some(isGone) ? list.filter(item => !isGone(item)) : list
}

export function eraseAt(map: TableMap, point: Point): TableMap {
  return {
    ...map,
    drawPaths: without(map.drawPaths, path => isOnPath(point, path)),
    wallSegments: without(map.wallSegments, wall => isOnWall(point, wall)),
    textLabels: without(map.textLabels, label => isOnLabel(point, label)),
    markers: without(map.markers, marker => isOnMarker(point, marker)),
  }
}

export function turnDoorAt(walls: DrawnWall[], point: Point): DrawnWall[] | null {
  const door = walls.find(({ isDoor, x1, y1, x2, y2 }) => isDoor && Math.hypot((x1 + x2) / 2 - point.x, (y1 + y2) / 2 - point.y) < DOOR_REACH)
  return door ? walls.map(wall => (wall === door ? { ...wall, doorState: NEXT_DOOR[wall.doorState ?? 'closed'] ?? 'closed' } : wall)) : null
}

export function brushCells(from: Point, to: Point, brush: number, grid: Grid): string[] {
  const { size, offsetX = 0, offsetY = 0 } = grid
  const radius = brush * size / 2
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (size / 2)))
  const cells = new Set<string>()
  for (let step = 0; step <= steps; step++) {
    const x = from.x + (to.x - from.x) * step / steps
    const y = from.y + (to.y - from.y) * step / steps
    cells.add(cellAt(x, y, grid))
    for (let column = Math.floor((x - radius - offsetX) / size); column <= (x + radius - offsetX) / size; column++) {
      for (let row = Math.floor((y - radius - offsetY) / size); row <= (y + radius - offsetY) / size; row++) {
        const center = { x: (column + 0.5) * size + offsetX, y: (row + 0.5) * size + offsetY }
        if (Math.hypot(center.x - x, center.y - y) <= radius) cells.add(`${column},${row}`)
      }
    }
  }
  return [...cells]
}

export function paintCells(revealed: Set<string>, cells: string[], isReveal: boolean): Set<string> {
  if (cells.every(cell => revealed.has(cell) === isReveal)) return revealed
  const next = new Set(revealed)
  cells.forEach(cell => (isReveal ? next.add(cell) : next.delete(cell)))
  return next
}

export function everyCell({ size }: Grid): Set<string> {
  const cells = new Set<string>()
  for (let column = 0; column < MAP_WIDTH / size; column++) {
    for (let row = 0; row < MAP_HEIGHT / size; row++) cells.add(`${column},${row}`)
  }
  return cells
}

export function placeDungeon(map: TableMap, { walls, notes }: Dungeon): TableMap {
  return {
    ...map,
    wallSegments: walls.map(wall => ({ ...wall, color: wall.isDoor ? '#dcb765' : '#f0e6d8', width: 4 })),
    markers: [
      ...map.markers.filter(({ fromDungeon }) => !fromDungeon),
      ...notes.map(({ x, y, title, creature }, index) => {
        const type = creature ? 'monster' : 'note'
        return {
          id: `sala-${Date.now()}-${index}`,
          x,
          y,
          type,
          title: title || getMarkerType(type).defaultTitle,
          description: creature ? `Criatura sugerida: ${creature}` : 'Entrada da masmorra',
          dc: null,
          revealed: false,
          fromDungeon: true,
        }
      }),
    ],
  }
}
