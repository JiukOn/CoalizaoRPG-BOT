import { useEffect, useEffectEvent, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { findRoute, type Route } from '../../../rules/pathfinding.ts'
import type { DrawnPath, DrawnWall } from '../../map/drawings.ts'
import { isOverToken, placeOf, snapToGrid } from '../../map/tokens.ts'
import { usePointers } from '../../map/usePointers.ts'
import { toMap, type Point } from '../../map/view.ts'
import type { TableBeing } from '../table/being.ts'
import type { AreaTemplate } from './Intent.tsx'
import { brushCells, eraseAt, findLabel, findMarker, paintCells, straighten, turnDoorAt, type MapMarker, type TableMap } from './tableMap.ts'
import { isFogTool, isWallTool, WALL_LOOKS, type ToolSettings } from './tools.ts'
import type { ChangeMap } from './useMaps.ts'
import type { useMapView } from './useMapView.ts'

export type MapBeing = TableBeing & { mapX?: number | null, mapY?: number | null, visionRadius?: number | null, visionCone?: boolean, visionAngle?: number, avatar?: string }

interface Drag {
  id: number
  start: Point
  grab: Point
  stops: Point[]
}

interface Options {
  map: TableMap
  beings: MapBeing[]
  settings: ToolSettings
  camera: ReturnType<typeof useMapView>
  onChange: ChangeMap
  onMove: (id: number, place: Point) => void
  onSelect: (id: number | null) => void
  onSheet: (being: MapBeing) => void
  onMenu: (being: MapBeing, point: Point) => void
  onMarker: (place: Point, marker?: MapMarker) => void
  onLabel: (place: Point, index?: number) => void
  onSignal: (place: Point) => void
}

const ROUTE_LINGERS_MS = 4000
const CLICK_PX = 5
const SMALLEST_WALL = 5

export function useMapTools({ map, beings, settings, camera, onChange, onMove, onSelect, onSheet, onMenu, onMarker, onLabel, onSignal }: Options) {
  const { view } = camera
  const [action, setAction] = useState<'pan' | 'token' | 'measure' | 'draw' | 'erase' | 'wall' | 'area' | 'fog' | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [path, setPath] = useState<DrawnPath | null>(null)
  const [wall, setWall] = useState<DrawnWall | null>(null)
  const [measure, setMeasure] = useState<[Point, Point] | null>(null)
  const [route, setRoute] = useState<Route | null>(null)
  const [area, setArea] = useState<AreaTemplate | null>(null)
  const [brushAt, setBrushAt] = useState<Point | null>(null)
  const pressed = useRef<Point>({ x: 0, y: 0 })
  const last = useRef<Point>({ x: 0, y: 0 })
  const lingering = useRef<ReturnType<typeof setTimeout>>(undefined)
  const grid = map.gridConfig
  const { tool } = settings

  const beingAt = (place: Point) => beings.findLast(being => isOverToken(place, being, grid.size))

  const reveal = (from: Point, to: Point) => onChange(current => {
    const revealedCells = paintCells(current.revealedCells, brushCells(from, to, settings.brush, current.gridConfig), tool === 'fog_reveal')
    return revealedCells === current.revealedCells ? current : { ...current, revealedCells }
  })

  const stop = () => {
    setAction(null)
    setDrag(null)
    setPath(null)
    setWall(null)
  }

  const cancel = () => {
    if (drag) onMove(drag.id, drag.start)
    if (action === 'measure') setMeasure(null)
    stop()
  }

  const startMeasure = (place: Point) => {
    clearTimeout(lingering.current)
    setRoute(null)
    setMeasure([place, place])
    setAction('measure')
  }

  const press = (point: Point, event: PointerEvent<HTMLElement>) => {
    const place = toMap(view, point)
    pressed.current = point
    last.current = place
    if (event.shiftKey || tool === 'measure') return startMeasure(place)
    if (tool === 'select') {
      const being = beingAt(place)
      if (being) {
        const start = placeOf(being)
        onSelect(being.tableId)
        setDrag({ id: being.tableId, start, grab: { x: place.x - start.x, y: place.y - start.y }, stops: [start, start] })
        return setAction('token')
      }
      const walls = findMarker(map.markers, place) ? null : turnDoorAt(map.wallSegments, place)
      if (walls) return onChange({ wallSegments: walls })
      onSelect(null)
    }
    if (tool === 'select' || tool === 'pan') return setAction('pan')
    if (tool === 'ping') return onSignal(place)
    if (tool === 'marker') return onMarker(place)
    if (tool === 'text') return onLabel(place)
    if (tool === 'draw') {
      setPath({ points: [place], color: settings.drawColor, size: settings.drawSize })
      return setAction('draw')
    }
    if (tool === 'erase') {
      onChange(current => eraseAt(current, place))
      return setAction('erase')
    }
    if (tool === 'aoe') {
      setArea({ ...settings.area, ...place, angle: 0 })
      return setAction('area')
    }
    if (isFogTool(tool)) {
      reveal(place, place)
      return setAction('fog')
    }
    if (isWallTool(tool)) {
      setWall({ x1: place.x, y1: place.y, x2: place.x, y2: place.y, ...WALL_LOOKS[tool] })
      setAction('wall')
    }
  }

  const dragTo = (point: Point, moved: Point) => {
    const place = toMap(view, point)
    if (action === 'pan') camera.pan(moved)
    if (action === 'token' && drag) {
      if (Math.hypot(point.x - pressed.current.x, point.y - pressed.current.y) < CLICK_PX && drag.stops.at(-1) === drag.start) return
      const free = { x: place.x - drag.grab.x, y: place.y - drag.grab.y }
      const arrival = settings.snaps ? snapToGrid(free, grid) : free
      onMove(drag.id, arrival)
      setDrag({ ...drag, stops: [...drag.stops.slice(0, -1), arrival] })
    }
    if (action === 'measure') setMeasure(current => (current ? [current[0], place] : null))
    if (action === 'draw') setPath(current => (current ? { ...current, points: [...(current.points ?? []), place] } : null))
    if (action === 'erase') onChange(current => eraseAt(current, place))
    if (action === 'area') setArea(current => (current ? { ...current, angle: Math.atan2(place.y - current.y, place.x - current.x) } : null))
    if (action === 'fog') reveal(last.current, place)
    if (action === 'wall') setWall(current => {
      if (!current) return null
      const end = straighten({ x: current.x1, y: current.y1 }, place)
      return { ...current, x2: end.x, y2: end.y }
    })
    last.current = place
  }

  const release = (point: Point) => {
    const isClick = Math.hypot(point.x - pressed.current.x, point.y - pressed.current.y) < CLICK_PX
    if (action === 'pan' && isClick && tool === 'select') {
      const place = toMap(view, point)
      const marker = findMarker(map.markers, place)
      if (marker) onMarker(place, marker)
    }
    if (action === 'draw' && path && (path.points?.length ?? 0) > 1) onChange(current => ({ ...current, drawPaths: [...current.drawPaths, path] }))
    if (action === 'wall' && wall && Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1) > SMALLEST_WALL) {
      onChange(current => ({ ...current, wallSegments: [...current.wallSegments, wall] }))
    }
    if (action === 'measure' && measure) {
      setRoute(findRoute(...measure, grid, map.wallSegments))
      lingering.current = setTimeout(() => {
        setMeasure(null)
        setRoute(null)
      }, ROUTE_LINGERS_MS)
    }
    stop()
  }

  const gestures = usePointers({
    onPress: press,
    onDrag: dragTo,
    onRelease: release,
    onCancel: cancel,
    onPinch: (middle, moved, factor) => camera.zoomAt(middle, factor, moved),
    onSignal: point => onSignal(toMap(view, point)),
    onHold: point => {
      const place = toMap(view, point)
      const being = beingAt(place)
      if (being) onMenu(being, point)
      else onSignal(place)
    },
  })

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') cancel()
    if (event.code !== 'Space') return
    event.preventDefault()
    setDrag(current => (current ? { ...current, stops: [...current.stops, current.stops.at(-1)!] } : null))
  })

  const isMoving = action === 'token'
  useEffect(() => {
    if (!isMoving) return
    const listen = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [isMoving])

  useEffect(() => () => clearTimeout(lingering.current), [])

  return {
    action,
    drag,
    path,
    wall,
    measure,
    route,
    area,
    brushAt: isFogTool(tool) ? brushAt : null,
    clearArea: () => setArea(null),
    handlers: {
      ...gestures,
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        gestures.onPointerMove(event)
        if (!isFogTool(tool)) return
        const box = event.currentTarget.getBoundingClientRect()
        setBrushAt({ x: event.clientX - box.left, y: event.clientY - box.top })
      },
      onPointerLeave: () => setBrushAt(null),
      onDoubleClick: (event: MouseEvent<HTMLElement>) => {
        if (tool !== 'select') return
        const box = event.currentTarget.getBoundingClientRect()
        const place = toMap(view, { x: event.clientX - box.left, y: event.clientY - box.top })
        const being = beingAt(place)
        if (being) return onSheet(being)
        const index = findLabel(map.textLabels, place)
        if (index >= 0) onLabel(place, index)
      },
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        event.preventDefault()
        const box = event.currentTarget.getBoundingClientRect()
        const point = { x: event.clientX - box.left, y: event.clientY - box.top }
        const being = beingAt(toMap(view, point))
        if (being) onMenu(being, point)
      },
    },
  }
}
