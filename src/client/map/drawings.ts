import { drawGlyph } from '@shared/icons/index.jsx'
import type { Wall } from '../../rules/vision.ts'
import type { Point } from './view.ts'

export interface DrawnPath {
  points?: Point[]
  color?: string
  size?: number
}

export interface DrawnWall extends Wall {
  color?: string
  width?: number
}

interface Stroke {
  color: string
  width: number
  dash?: number[]
  alpha?: number
  glyph?: string
}

const BONE = '#efe6d4'
const REMEMBERED = '#c0b0a6'
const THINNEST = 1.5
const DOOR_COLORS: Record<string, string> = { open: '#9bbf74', closed: '#CD853F', locked: '#e4573d' }

function strokeOf(wall: DrawnWall): Stroke {
  if (wall.isDoor) {
    const isOpen = wall.doorState === 'open'
    return {
      color: DOOR_COLORS[wall.doorState ?? 'closed'] ?? '#CD853F',
      width: wall.width || 4,
      glyph: wall.doorState === 'locked' ? 'cadeado' : 'porta',
      ...(isOpen ? { dash: [6, 8], alpha: 0.5 } : {}),
    }
  }
  if (wall.isWindow || wall.wallType === 'window') return { color: '#7cc2ab', width: wall.width || 3.5, dash: [8, 4], glyph: 'janela' }
  if (wall.isOneWay || wall.wallType === 'cliff') return { color: '#b98ba6', width: wall.width || 4, dash: [12, 4], glyph: 'camadas' }
  return { color: wall.color || '#dcb765', width: wall.width || 3 }
}

export function paintWall(ctx: CanvasRenderingContext2D, wall: DrawnWall, zoom = 1, isRemembered = false) {
  const { color, width, dash = [], alpha = 1, glyph } = strokeOf(wall)
  const thickness = Math.max(width, THINNEST / zoom)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(wall.x1, wall.y1)
  ctx.lineTo(wall.x2, wall.y2)
  if (isRemembered) {
    ctx.strokeStyle = REMEMBERED
    ctx.lineWidth = thickness
    ctx.stroke()
    ctx.restore()
    return
  }
  ctx.setLineDash(dash)
  ctx.strokeStyle = color
  ctx.lineWidth = thickness + 5
  ctx.globalAlpha = alpha * 0.25
  ctx.stroke()
  ctx.lineWidth = thickness
  ctx.globalAlpha = alpha
  ctx.stroke()
  ctx.globalAlpha = 1
  if (glyph) drawGlyph(ctx, glyph, (wall.x1 + wall.x2) / 2, (wall.y1 + wall.y2) / 2, 18, BONE)
  ctx.restore()
}

export function paintPath(ctx: CanvasRenderingContext2D, { points = [], color = '#FF4444', size = 4 }: DrawnPath, zoom = 1) {
  if (points.length < 2) return
  ctx.save()
  ctx.beginPath()
  points.forEach(({ x, y }, index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(size, THINNEST / zoom)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.restore()
}
