import { pickOne, randomInt } from './random.ts'
import type { Random } from './random.ts'

export interface DungeonRequest {
  size: number
  cell: number
  rooms: number
  creatures: string[]
}

interface Room {
  name: string
  column: number
  row: number
}

export interface Wall {
  x1: number
  y1: number
  x2: number
  y2: number
  isDoor: boolean
  doorState: 'closed'
}

export interface RoomNote {
  x: number
  y: number
  title: string
  creature: string | null
}

const ROOM_NAMES = [
  'Salão', 'Cela', 'Depósito', 'Biblioteca', 'Capela', 'Cozinha',
  'Cripta', 'Arsenal', 'Oficina', 'Poço', 'Dormitório', 'Adega', 'Jardim interno',
]
const SMALLEST_ROOM = 5
const LARGEST_ROOM = 9

function shuffle<T>(list: readonly T[], random: Random): T[] {
  return list
    .map(value => ({ value, order: random() }))
    .sort((a, b) => a.order - b.order)
    .map(entry => entry.value)
}

function arrangeRooms(total: number, columns: number, random: Random): Room[] {
  const names = shuffle(ROOM_NAMES, random)
  return Array.from({ length: total }, (_, index) => {
    const row = Math.floor(index / columns)
    const position = index % columns
    return {
      name: index === 0 ? 'Entrada' : names[(index - 1) % names.length]!,
      column: row % 2 === 0 ? position : columns - 1 - position,
      row,
    }
  })
}

function drawLines(count: number, { size, cell }: DungeonRequest, random: Random): number[] {
  const cells = Math.floor(size / cell)
  const largest = Math.min(LARGEST_ROOM, Math.max(1, Math.floor((cells - 2) / count)))
  const lengths = Array.from({ length: count }, () => randomInt(Math.min(SMALLEST_ROOM, largest), largest, random))
  const total = lengths.reduce((sum, length) => sum + length, 0)
  const lines = [Math.floor((cells - total) / 2)]
  for (const length of lengths) lines.push(lines.at(-1)! + length)
  return lines.map(line => line * cell)
}

function wallLine(x1: number, y1: number, x2: number, y2: number, cell: number, hasDoor: boolean): Wall[] {
  const wall = (ax: number, ay: number, bx: number, by: number, isDoor = false): Wall =>
    ({ x1: ax, y1: ay, x2: bx, y2: by, isDoor, doorState: 'closed' })
  if (!hasDoor) return [wall(x1, y1, x2, y2)]
  const length = Math.max(x2 - x1, y2 - y1)
  const start = Math.floor(length / cell / 2) * cell
  const alongX = y1 === y2 ? 1 : 0
  const alongY = 1 - alongX
  const at = (distance: number) => [x1 + distance * alongX, y1 + distance * alongY] as const
  const [doorX, doorY] = at(start)
  const [endX, endY] = at(start + cell)
  return [
    wall(x1, y1, doorX, doorY),
    wall(doorX, doorY, endX, endY, true),
    wall(endX, endY, x2, y2),
  ].filter(part => part.x1 !== part.x2 || part.y1 !== part.y2)
}

export function generateDungeon(request: DungeonRequest, random: Random = Math.random) {
  const columns = Math.ceil(Math.sqrt(request.rooms))
  const xs = drawLines(columns, request, random)
  const ys = drawLines(Math.ceil(request.rooms / columns), request, random)
  const rooms = arrangeRooms(request.rooms, columns, random)
  const orderAt = new Map(rooms.map((room, index) => [`${room.column},${room.row}`, index]))

  const walls = rooms.flatMap((room, index) => {
    const left = xs[room.column]!
    const right = xs[room.column + 1]!
    const top = ys[room.row]!
    const bottom = ys[room.row + 1]!
    const connects = (column: number, row: number) => {
      const other = orderAt.get(`${column},${row}`)
      return other !== undefined && Math.abs(other - index) === 1
    }
    const isEntrance = index === 0
    const hasRoom = (column: number, row: number) => orderAt.has(`${column},${row}`)
    return [
      ...wallLine(left, top, right, top, request.cell, connects(room.column, room.row - 1)),
      ...wallLine(left, top, left, bottom, request.cell, isEntrance || connects(room.column - 1, room.row)),
      ...(hasRoom(room.column + 1, room.row) ? [] : wallLine(right, top, right, bottom, request.cell, false)),
      ...(hasRoom(room.column, room.row + 1) ? [] : wallLine(left, bottom, right, bottom, request.cell, false)),
    ]
  })

  const notes: RoomNote[] = rooms.map((room, index) => ({
    x: (xs[room.column]! + xs[room.column + 1]!) / 2,
    y: (ys[room.row]! + ys[room.row + 1]!) / 2,
    title: room.name,
    creature: index === 0 ? null : pickOne(request.creatures, random) ?? null,
  }))
  return { walls, notes }
}

export type Dungeon = ReturnType<typeof generateDungeon>
