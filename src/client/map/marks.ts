import { METERS_PER_SQUARE } from '../../rules/pathfinding.ts'
import type { Point } from './view.ts'

const NEAR = '#9bbf74'
const FAR = '#dcb765'
const TOO_FAR = '#e4573d'
const MELEE_METERS = 1.5
const SHORT_RANGE_METERS = 15

export const middle = (from: Point, to: Point): Point => ({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 })

export function rangeColor(meters: number) {
  if (meters <= MELEE_METERS) return NEAR
  return meters <= SHORT_RANGE_METERS ? FAR : TOO_FAR
}

export function moveColor(meters: number, range: { sureMeters: number, bestMeters: number }) {
  if (meters <= range.sureMeters) return NEAR
  return meters <= range.bestMeters ? FAR : TOO_FAR
}

export function paintLine(ctx: CanvasRenderingContext2D, points: Point[], color: string, zoom: number, dash: number[] = []) {
  ctx.save()
  ctx.beginPath()
  points.forEach(({ x, y }, index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.setLineDash(dash.map(length => length / zoom))
  ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  ctx.lineWidth = 3 / zoom
  ctx.stroke()
  ctx.restore()
}

export function paintDot(ctx: CanvasRenderingContext2D, { x, y }: Point, radius: number, color: string) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

export function paintRing(ctx: CanvasRenderingContext2D, { x, y }: Point, radius: number, color: string, width: number) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

export function paintBadge(ctx: CanvasRenderingContext2D, { x, y }: Point, text: string, color: string, zoom: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1 / zoom, 1 / zoom)
  ctx.font = '700 13px "Alegreya Sans", sans-serif'
  const width = ctx.measureText(text).width + 16
  ctx.beginPath()
  ctx.roundRect(-width / 2, -11, width, 22, 2)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)'
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

export function paintTarget(ctx: CanvasRenderingContext2D, from: Point, to: Point, gridSize: number, zoom: number) {
  const meters = Math.hypot(to.x - from.x, to.y - from.y) / gridSize * METERS_PER_SQUARE
  const color = rangeColor(meters)
  paintLine(ctx, [from, to], color, zoom, [6, 6])
  paintBadge(ctx, middle(from, to), `${meters.toFixed(1).replace('.', ',')} m`, color, zoom)

  const radius = gridSize / 2 + 8
  paintRing(ctx, to, radius, TOO_FAR, 2.5 / zoom)
  ctx.beginPath()
  for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
    ctx.moveTo(to.x + x * (radius - 5), to.y + y * (radius - 5))
    ctx.lineTo(to.x + x * (radius + 6), to.y + y * (radius + 6))
  }
  ctx.stroke()
}
