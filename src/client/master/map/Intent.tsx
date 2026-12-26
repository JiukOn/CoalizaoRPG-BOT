import { useCallback, useEffect, useState, type RefObject } from 'react'
import { METERS_PER_SQUARE } from '../../../rules/pathfinding.ts'
import { paintPath, paintWall, type DrawnPath, type DrawnWall } from '../../map/drawings.ts'
import Layer, { type Paint } from '../../map/Layer.tsx'
import { moveColor, paintBadge, paintDot, paintLine, paintRing, paintTarget } from '../../map/marks.ts'
import type { Point, Size, View } from '../../map/view.ts'

export interface AreaTemplate extends Point {
  shape: 'circle' | 'cone' | 'line'
  radiusMeters: number
  color: string
  angle?: number
}

interface Movement {
  points: Point[]
  range: { sureMeters: number, bestMeters: number }
}

interface Props {
  surfaceRef: RefObject<HTMLElement | null>
  view: View
  gridSize: number
  path: DrawnPath | null
  wall: DrawnWall | null
  measure: [Point, Point] | null
  route: Point[] | null
  target: [Point, Point] | null
  area: AreaTemplate | null
  caught: Point[]
  movement: Movement | null
}

const MEASURE = '#b98ba6'
const ROUTE = '#9bbf74'
const HALF_CONE = Math.PI / 4

function paintArea(ctx: CanvasRenderingContext2D, { shape, x, y, radiusMeters, color, angle = 0 }: AreaTemplate, gridSize: number, zoom: number) {
  const radius = radiusMeters / METERS_PER_SQUARE * gridSize
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.beginPath()
  if (shape === 'circle') ctx.arc(0, 0, radius, 0, Math.PI * 2)
  if (shape === 'line') ctx.rect(0, -gridSize / 2, radius, gridSize)
  if (shape === 'cone') {
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, radius, -HALF_CONE, HALF_CONE)
    ctx.closePath()
  }
  ctx.fillStyle = `${color}33`
  ctx.fill()
  ctx.setLineDash([8 / zoom, 6 / zoom])
  ctx.strokeStyle = color
  ctx.lineWidth = 2.5 / zoom
  ctx.stroke()
  ctx.restore()
}

function paintMovement(ctx: CanvasRenderingContext2D, { points, range }: Movement, gridSize: number, zoom: number) {
  const length = points.reduce((sum, point, index) => {
    const before = points[index - 1]
    return before ? sum + Math.hypot(point.x - before.x, point.y - before.y) : sum
  }, 0)
  const last = points.at(-1)
  if (!last || !length) return
  const meters = Math.round(length / gridSize * METERS_PER_SQUARE * 10) / 10
  const color = moveColor(meters, range)
  paintLine(ctx, points, color, zoom, [6, 4])
  points.forEach(point => paintDot(ctx, point, 4 / zoom, color))
  paintBadge(ctx, { x: last.x, y: last.y - gridSize / 2 - 24 / zoom }, `${String(meters).replace('.', ',')} m`, color, zoom)
}

export default function Intent({ surfaceRef, view, gridSize, path, wall, measure, route, target, area, caught, movement }: Props) {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })

  useEffect(() => {
    if (!surfaceRef.current) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) })
    })
    observer.observe(surfaceRef.current)
    return () => observer.disconnect()
  }, [surfaceRef])

  const paint = useCallback<Paint>((ctx, zoom) => {
    if (path) paintPath(ctx, path, zoom)
    if (wall) paintWall(ctx, wall, zoom)
    if (measure) {
      paintLine(ctx, measure, MEASURE, zoom, [6, 5])
      measure.forEach(point => paintDot(ctx, point, 5 / zoom, MEASURE))
    }
    if (route) paintLine(ctx, route, ROUTE, zoom)
    if (target) paintTarget(ctx, ...target, gridSize, zoom)
    if (area) {
      paintArea(ctx, area, gridSize, zoom)
      caught.forEach(point => paintRing(ctx, point, gridSize / 2 + 6, area.color, 3 / zoom))
    }
    if (movement) paintMovement(ctx, movement, gridSize, zoom)
  }, [path, wall, measure, route, target, area, caught, movement, gridSize])

  return path || wall || measure || route || target || area || movement
    ? <Layer size={size} view={view} paint={paint} />
    : null
}
