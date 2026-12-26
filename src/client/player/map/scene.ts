import { drawGlyph } from '@shared/icons/index.jsx'
import { getEntityInitials } from '@shared/utils/entityFormatting.js'
import { MARKER_TYPES } from '@shared/utils/mapMarkers.js'
import { getEntityKind, type Entity } from '../../../rules/entity.ts'
import { coverMap } from '../../../rules/mapImage.ts'
import { MAP_HEIGHT, MAP_WIDTH, type Grid, type Token } from '../../../rules/vision.ts'
import type { DrawnPath, DrawnWall } from '../../map/drawings.ts'
import { paintRing } from '../../map/marks.ts'
import type { Point } from '../../map/view.ts'

export interface MapEntity extends Entity, Token {
  name?: string
  elevation?: number
  conditions?: string[]
}

export interface TextLabel extends Point {
  text: string
  color?: string
  fontSize?: number
}

export interface Marker extends Point {
  id: string
  type: string
  title: string
}

export interface PlayerMapData {
  id?: string | number
  image?: string | null
  gridConfig: Grid & { show?: boolean }
  drawPaths?: DrawnPath[] | null
  wallSegments?: DrawnWall[] | null
  textLabels?: TextLabel[] | null
  markers?: Marker[] | null
  revealedCells?: string[] | null
  fogEnabled?: boolean
}

type Outline = [number, number][]

const BONE = '#efe6d4'
const PLATE = '#32262d'
const TOKENS: Record<string, { outline: Outline, color: string }> = {
  hero: { color: '#7cc2ab', outline: [[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1], [-0.87, 0.5], [-0.87, -0.5]] },
  npc: { color: '#dcb765', outline: [[-0.5, -0.82], [0.82, -0.82], [0.82, 0.5], [0.5, 0.82], [-0.82, 0.82], [-0.82, -0.5]] },
  creature: { color: '#e4573d', outline: [[0, -1], [1, 0], [0, 1], [-1, 0]] },
}
const CONDITION_COLORS: Record<string, string> = {
  bleeding: '#e4573d', poisoned: '#9bbf74', burning: '#dcb765',
  frozen: '#7cc2ab', stunned: '#dcb765', blessed: '#b98ba6',
  invisible: '#c0b0a6', frightened: '#b98ba6', prone: '#c0b0a6',
  concentrating: '#7cc2ab', shielded: '#7cc2ab', exhausted: '#c0b0a6',
}

export const placeOf = (token: Token): Point => ({ x: token.mapX ?? 0, y: token.mapY ?? 0 })

export function paintGround(ctx: CanvasRenderingContext2D, picture: HTMLImageElement | null) {
  ctx.fillStyle = '#3a2d34'
  ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT)
  if (!picture) return
  const { x, y, width, height } = coverMap(picture)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, MAP_WIDTH, MAP_HEIGHT)
  ctx.clip()
  ctx.drawImage(picture, x, y, width, height)
  ctx.restore()
}

export function paintGrid(ctx: CanvasRenderingContext2D, { size, offsetX = 0, offsetY = 0 }: Grid, zoom: number) {
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)'
  ctx.lineWidth = 1 / zoom
  ctx.beginPath()
  for (let x = offsetX; x <= MAP_WIDTH; x += size) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, MAP_HEIGHT)
  }
  for (let y = offsetY; y <= MAP_HEIGHT; y += size) {
    ctx.moveTo(0, y)
    ctx.lineTo(MAP_WIDTH, y)
  }
  ctx.stroke()
}

export function paintLabel(ctx: CanvasRenderingContext2D, { x, y, text, color = '#FFFFFF', fontSize = 14 }: TextLabel) {
  ctx.save()
  ctx.font = `700 ${fontSize}px "Alegreya Sans", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)'
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
  ctx.restore()
}

export function paintMarker(ctx: CanvasRenderingContext2D, { x, y, type, title }: Marker) {
  const { icon, color } = (MARKER_TYPES as Record<string, { icon: string, color: string }>)[type] ?? MARKER_TYPES.secret
  ctx.beginPath()
  ctx.arc(x, y, 14, 0, Math.PI * 2)
  ctx.fillStyle = PLATE
  ctx.fill()
  paintRing(ctx, { x, y }, 14, color, 2)
  drawGlyph(ctx, icon, x, y, 16, BONE)
  paintLabel(ctx, { x, y: y + 26, text: title, color })
}

function trace(ctx: CanvasRenderingContext2D, outline: Outline, radius: number) {
  ctx.beginPath()
  outline.forEach(([x, y], index) => (index ? ctx.lineTo(x * radius, y * radius) : ctx.moveTo(x * radius, y * radius)))
  ctx.closePath()
}

export function paintToken(ctx: CanvasRenderingContext2D, entity: MapEntity, gridSize: number, zoom: number, isMine: boolean) {
  const { x, y } = placeOf(entity)
  const { outline, color } = TOKENS[getEntityKind(entity) ?? 'npc'] ?? TOKENS.npc!
  const radius = gridSize / 2
  ctx.save()
  ctx.translate(x, y)
  trace(ctx, outline, radius)
  ctx.fillStyle = isMine ? BONE : color
  ctx.fill()
  trace(ctx, outline, radius * (isMine ? 0.82 : 0.88))
  ctx.fillStyle = PLATE
  ctx.fill()
  ctx.fillStyle = BONE
  ctx.font = `600 ${gridSize * 0.52}px "Grenze Gotisch", serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(getEntityInitials(entity.name), 0, gridSize * 0.03)
  ctx.globalAlpha = 0.7
  entity.conditions?.forEach((condition, index) => {
    paintRing(ctx, { x: 0, y: 0 }, radius + 6 + index * 4, CONDITION_COLORS[condition] ?? '#FFFFFF', 2 / zoom)
  })
  ctx.restore()
}
