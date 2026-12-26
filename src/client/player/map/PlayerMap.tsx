import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Glyph } from '@shared/icons/index.jsx'
import { getAttributeBonus } from '../../../rules/attributes.ts'
import { movementRange } from '../../../rules/movement.ts'
import { METERS_PER_SQUARE } from '../../../rules/pathfinding.ts'
import { MAP_HEIGHT, MAP_WIDTH, cellAt, computeSight, isTokenVisible, litCellsOnMap, type Grid } from '../../../rules/vision.ts'
import { paintPath, paintWall } from '../../map/drawings.ts'
import { paintFog, shadeCells } from '../../map/fog.ts'
import Layer, { type Paint } from '../../map/Layer.tsx'
import { middle, moveColor, paintBadge, paintLine, paintRing, paintTarget } from '../../map/marks.ts'
import { centerOn, middleOf, toMap, zoomAround, type Point, type Size, type View } from '../../map/view.ts'
import PingLayer, { type Ping } from './PingLayer.tsx'
import WeatherLayer from './WeatherLayer.tsx'
import { paintGrid, paintGround, paintLabel, paintMarker, paintToken, placeOf, type MapEntity, type PlayerMapData } from './scene.ts'
import { useExplored } from './useExplored.ts'
import { useMapImage } from './useMapImage.ts'
import { usePointers } from './usePointers.ts'

type Id = string | number

interface Props {
  mapData: PlayerMapData | null
  imageAddress: string | null
  myEntity?: MapEntity | null
  entityMap: Record<string, MapEntity>
  party?: MapEntity[]
  pings?: Ping[]
  onPingsChange?: (pings: Ping[]) => void
  playerName?: string
  targetedEntityId?: Id | null
  onSelectTarget?: (id: Id) => void
  wsSend?: (type: string, payload: object) => void
  weather?: string
}

const CLOSEST = 4
const FARTHEST = 0.2
const PING_COLOR = '#7cc2ab'
const DARKNESS = '#1d1419'
const SHROUD = 'rgba(24, 15, 20, 0.55)'
const NOBODY: MapEntity[] = []
const NO_PINGS: Ping[] = []
const EMPTY_SIZE = { width: 0, height: 0 }
const START_VIEW = { x: 0, y: 0, zoom: 1 }

const idOf = (entity: MapEntity): Id => entity.tableId || entity.id || ''
const limitZoom = (zoom: number) => Math.min(CLOSEST, Math.max(FARTHEST, zoom))

function isOver(point: Point, entity: MapEntity, gridSize: number) {
  const place = placeOf(entity)
  return Math.abs(point.x - place.x) <= gridSize / 2 && Math.abs(point.y - place.y) <= gridSize / 2
}

function snap({ x, y }: Point, { size, offsetX = 0, offsetY = 0 }: Grid): Point {
  const column = Math.floor((x - offsetX) / size)
  const row = Math.floor((y - offsetY) / size)
  return { x: (column + 0.5) * size + offsetX, y: (row + 0.5) * size + offsetY }
}

export default function PlayerMap({
  mapData, imageAddress, myEntity: hero, party = NOBODY, entityMap, pings = NO_PINGS, onPingsChange, playerName = 'Jogador',
  targetedEntityId = null, onSelectTarget, wsSend, weather = 'none',
}: Props) {
  const myEntity = hero ?? null
  const surfaceRef = useRef<HTMLDivElement>(null)
  const isCentered = useRef(false)
  const [size, setSize] = useState<Size>(EMPTY_SIZE)
  const [view, setView] = useState<View>(START_VIEW)
  const [press, setPress] = useState<'token' | 'pan' | null>(null)
  const [destination, setDestination] = useState<Point | null>(null)

  const picture = useMapImage(imageAddress)
  const { id: mapId, gridConfig: grid, wallSegments, drawPaths, textLabels, markers, revealedCells, fogEnabled } = mapData ?? {}
  const entities = useMemo(() => Object.values(entityMap), [entityMap])
  const sight = useMemo(() => {
    const lit = litCellsOnMap(mapData, entities)
    const viewers = myEntity ? [myEntity] : party
    return new Set(viewers.flatMap(viewer => [...computeSight(viewer, mapData, lit)]))
  }, [myEntity, party, mapData, entities])
  const revealed = useMemo(() => new Set(revealedCells ?? []), [revealedCells])
  const explored = useExplored(`${mapId}|${grid?.size}`, sight)

  const isMine = useCallback((entity: MapEntity) => myEntity !== null && String(idOf(entity)) === String(idOf(myEntity)), [myEntity])
  const others = useMemo(() => entities
    .filter(entity => !isMine(entity) && isTokenVisible(entity, mapData, sight, revealed))
    .sort((a, b) => (a.elevation || 0) - (b.elevation || 0)), [entities, isMine, mapData, sight, revealed])
  const target = targetedEntityId === null
    ? null
    : entities.find(entity => entity.tableId === targetedEntityId || entity.id === targetedEntityId) ?? null

  const fog = useMemo(() => {
    if (!fogEnabled || !grid) return null
    const canvas = document.createElement('canvas')
    shadeCells(canvas, grid, cell => {
      if (sight.has(cell) || revealed.has(cell)) return null
      return explored.has(cell) ? SHROUD : DARKNESS
    })
    return canvas
  }, [fogEnabled, grid, sight, revealed, explored])

  const paintBack = useCallback<Paint>((ctx, zoom) => {
    paintGround(ctx, picture)
    if (grid?.show) paintGrid(ctx, grid, zoom)
    drawPaths?.forEach(path => paintPath(ctx, path, zoom))
    textLabels?.forEach(label => paintLabel(ctx, label))
  }, [picture, grid, drawPaths, textLabels])

  const paintScene = useCallback<Paint>((ctx, zoom) => {
    if (!grid) return
    wallSegments?.forEach(wall => {
      const { x, y } = middle({ x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 })
      const cell = cellAt(x, y, grid)
      const isVisible = !fogEnabled || sight.has(cell) || revealed.has(cell)
      if (isVisible || explored.has(cell)) paintWall(ctx, wall, zoom, !isVisible)
    })
    others.forEach(entity => paintToken(ctx, entity, grid.size, zoom, false))
    if (fog) paintFog(ctx, fog, grid)
    markers?.forEach(marker => paintMarker(ctx, marker))
    if (myEntity) paintToken(ctx, myEntity, grid.size, zoom, true)
  }, [grid, wallSegments, fogEnabled, sight, revealed, explored, others, fog, markers, myEntity])

  const paintIntent = useCallback<Paint>((ctx, zoom) => {
    if (!grid || !myEntity) return
    const origin = placeOf(myEntity)
    if (target) paintTarget(ctx, origin, placeOf(target), grid.size, zoom)
    if (!destination) return
    const squares = Math.hypot(destination.x - origin.x, destination.y - origin.y) / grid.size
    const meters = Math.round(squares * METERS_PER_SQUARE * 10) / 10
    const color = moveColor(meters, movementRange(getAttributeBonus(myEntity, 'dex')))
    paintLine(ctx, [origin, destination], color, zoom, [8, 6])
    paintRing(ctx, destination, grid.size / 2, color, 2 / zoom)
    paintBadge(ctx, middle(origin, destination), `${String(meters).replace('.', ',')} m`, color, zoom)
  }, [grid, myEntity, target, destination])

  useEffect(() => {
    const surface = surfaceRef.current
    if (!surface) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) })
    })
    const zoomWithWheel = (event: WheelEvent) => {
      event.preventDefault()
      const box = surface.getBoundingClientRect()
      const point = { x: event.clientX - box.left, y: event.clientY - box.top }
      setView(current => zoomAround(current, point, limitZoom(current.zoom * Math.exp(-event.deltaY * 0.001))))
    }
    observer.observe(surface)
    surface.addEventListener('wheel', zoomWithWheel, { passive: false })
    return () => {
      observer.disconnect()
      surface.removeEventListener('wheel', zoomWithWheel)
    }
  }, [])

  const heroX = myEntity?.mapX ?? null
  const heroY = myEntity?.mapY ?? null
  const hasMap = mapData !== null
  useEffect(() => {
    if (isCentered.current || !hasMap || !size.width || heroX === null || heroY === null) return
    isCentered.current = true
    queueMicrotask(() => setView(current => centerOn({ x: heroX, y: heroY }, size, current.zoom)))
  }, [hasMap, heroX, heroY, size])

  const stop = () => {
    setPress(null)
    setDestination(null)
  }

  useEffect(() => {
    if (press !== 'token') return
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') stop() }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [press])

  const signal = (place: Point) => {
    const ping = { ...place, color: PING_COLOR, author: playerName }
    wsSend?.('map_ping', { data: ping })
    onPingsChange?.([...pings, { ...ping, startTime: Date.now() }])
  }
  const clearPings = useCallback(() => onPingsChange?.([]), [onPingsChange])
  const zoomBy = (factor: number) => setView(current => zoomAround(current, middleOf(size), limitZoom(current.zoom * factor)))
  const myPlace = { x: heroX ?? MAP_WIDTH / 2, y: heroY ?? MAP_HEIGHT / 2 }

  const gestures = usePointers({
    onPress(point) {
      const place = toMap(view, point)
      if (grid && myEntity && isOver(place, myEntity, grid.size)) {
        setPress('token')
        return
      }
      const clicked = grid && others.find(entity => isOver(place, entity, grid.size))
      if (clicked) onSelectTarget?.(idOf(clicked))
      else setPress('pan')
    },
    onDrag(point, moved) {
      if (press === 'token' && grid) setDestination(snap(toMap(view, point), grid))
      if (press === 'pan') setView(current => ({ ...current, x: current.x + moved.x, y: current.y + moved.y }))
    },
    onRelease(point) {
      if (press === 'token' && grid && myEntity) {
        const arrival = snap(toMap(view, point), grid)
        const start = snap(placeOf(myEntity), grid)
        if (arrival.x !== start.x || arrival.y !== start.y) {
          wsSend?.('token_move', { data: { id: idOf(myEntity), changes: { mapX: arrival.x, mapY: arrival.y } } })
        }
      }
      stop()
    },
    onCancel: stop,
    onPinch(center, moved, factor) {
      setView(current => zoomAround({ ...current, x: current.x + moved.x, y: current.y + moved.y }, center, limitZoom(current.zoom * factor)))
    },
    onSignal: point => signal(toMap(view, point)),
  })

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#2b2126' }}>
      <div
        ref={surfaceRef}
        data-testid="player-map"
        style={{ position: 'absolute', inset: 0, touchAction: 'none', cursor: press ? 'grabbing' : 'grab' }}
        onContextMenu={event => event.preventDefault()}
        {...gestures}
      >
        {mapData ? (
          <>
            <Layer size={size} view={view} paint={paintBack} />
            <Layer size={size} view={view} paint={paintScene} />
            {(target || destination) && <Layer size={size} view={view} paint={paintIntent} />}
            {pings.length > 0 && <PingLayer pings={pings} size={size} view={view} onFinish={clearPings} />}
          </>
        ) : (
          <h2 style={{ height: '100%', display: 'grid', placeItems: 'center' }}>Aguardando o mapa</h2>
        )}
        {weather !== 'none' && <WeatherLayer weather={weather} size={size} />}
      </div>
      <div className="plate map-tools">
        {wsSend && <button className="btn btn-ghost btn-icon" title="Chamar atenção para o meu lugar" aria-label="Chamar atenção para o meu lugar" onClick={() => signal(myPlace)}>
          <Glyph name="marcador" />
        </button>}
        {myEntity && <button className="btn btn-ghost btn-icon" title="Centralizar no meu herói" aria-label="Centralizar no meu herói" onClick={() => setView(current => centerOn(myPlace, size, current.zoom))}>
          <Glyph name="alvo" />
        </button>}
        <button className="btn btn-ghost btn-icon" title="Aproximar" aria-label="Aproximar" onClick={() => zoomBy(1.2)}>
          <Glyph name="mais" size={16} />
        </button>
        <button className="btn btn-ghost btn-icon" title="Afastar" aria-label="Afastar" onClick={() => zoomBy(1 / 1.2)}>
          <Glyph name="min" size={16} />
        </button>
      </div>
    </div>
  )
}
