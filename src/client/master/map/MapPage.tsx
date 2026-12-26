import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useServer } from '@master/context/ServerContext.jsx'
import { usePanels } from '@shared/components/Panels.jsx'
import { Glyph } from '@shared/icons/index.jsx'
import { getEntityName } from '@shared/utils/entityFormatting.js'
import { db } from '@services/database.js'
import { distanceToLeave, isInArea } from '../../../rules/area.ts'
import { getAttributeBonus, getCurrentHp, getMaxHp } from '../../../rules/attributes.ts'
import { getEntityKind, KIND_TABLES } from '../../../rules/entity.ts'
import { canMount, moveWithRiders, removeFromTable, setMount } from '../../../rules/mounts.ts'
import { movementRange } from '../../../rules/movement.ts'
import { METERS_PER_SQUARE } from '../../../rules/pathfinding.ts'
import { tokenScale } from '../../../rules/size.ts'
import { computeSight, isTokenVisible, litCellsOnMap, MAP_HEIGHT, MAP_WIDTH } from '../../../rules/vision.ts'
import { getMarkerType } from '../../map/markers.ts'
import PingLayer, { type Ping } from '../../map/PingLayer.tsx'
import { placeOf } from '../../map/tokens.ts'
import type { Point } from '../../map/view.ts'
import WeatherLayer from '../../map/WeatherLayer.tsx'
import AreaAttack, { type AreaOutcome } from '../AreaAttack.tsx'
import ContextMenu, { type MenuOption } from '../ContextMenu.tsx'
import DungeonGenerator from '../DungeonGenerator.tsx'
import { saveGridSize } from '../grid.ts'
import type { UpdateBeing } from '../table/being.ts'
import Conditions from '../table/Conditions.tsx'
import { MASTER } from '../table/messages.ts'
import Drawings from './Drawings.tsx'
import FogCover from './FogCover.tsx'
import Intent from './Intent.tsx'
import LabelWindow from './LabelWindow.tsx'
import LifeWindow from './LifeWindow.tsx'
import MapList from './MapList.tsx'
import MarkerWindow from './MarkerWindow.tsx'
import PictureInput from './PictureInput.tsx'
import SightWindow from './SightWindow.tsx'
import TellyWindow from './TellyWindow.tsx'
import Token from './Token.tsx'
import Toolbar from './Toolbar.tsx'
import WeatherWindow from './WeatherWindow.tsx'
import { firstSpot, placeDungeon, type MapMarker } from './tableMap.ts'
import { CURSORS, START_SETTINGS, type ToolSettings } from './tools.ts'
import { useMaps } from './useMaps.ts'
import { useMapTools, type MapBeing } from './useMapTools.ts'
import { useMapView } from './useMapView.ts'
import styles from './Map.module.css'

interface Props {
  beings: MapBeing[]
  onChangeBeings: (change: (beings: MapBeing[]) => MapBeing[]) => void
  onUpdate: UpdateBeing
  headerSlot: HTMLElement | null
  isBare: boolean
  onOpenSheet: (being: object) => void
  onFocus: (tableId: number) => void
}

type Window =
  | { kind: 'life' | 'sight' | 'conditions', id: number }
  | { kind: 'marker', place: Point, marker?: MapMarker }
  | { kind: 'label', place: Point, index?: number }
  | { kind: 'weather' | 'dungeon' | 'telly' | 'area' }

const PING_COLOR = '#b98ba6'
const NEARBY_SQUARES = 3

const inMeters = (meters: number) => `${meters.toFixed(1).replace('.', ',')} m`

export default function MapPage({ beings, onChangeBeings, onUpdate, headerSlot, isBare, onOpenSheet, onFocus }: Props) {
  const { serverOnline, broadcast } = useServer()
  const { setMapOnly } = usePanels()
  const maps = useMaps(serverOnline, broadcast)
  const { map, change } = maps
  const { gridConfig: grid, wallSegments: walls } = map
  const surfaceRef = useRef<HTMLDivElement>(null)
  const camera = useMapView(surfaceRef)
  const { view, size } = camera
  const [settings, setSettings] = useState<ToolSettings>(START_SETTINGS)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [targetId, setTargetId] = useState<number | null>(null)
  const [pings, setPings] = useState<Ping[]>([])
  const [menu, setMenu] = useState<{ id: number, position: Point } | null>(null)
  const [shown, setShown] = useState<Window | null>(null)
  const [telly, setTelly] = useState<{ hidesHeroes: boolean } | null>(null)
  const [isHintGone, setIsHintGone] = useState(false)
  const hasTools = !telly && !isBare
  const close = () => setShown(null)

  if (telly && !isBare) setTelly(null)

  useEffect(() => saveGridSize(grid.size), [grid.size])

  useEffect(() => {
    if (!beings.some(({ mapX, mapY }) => mapX == null || mapY == null)) return
    onChangeBeings(current => current.map((being, index) => {
      if (being.mapX != null && being.mapY != null) return being
      const spot = firstSpot(index, grid.size)
      return { ...being, mapX: being.mapX ?? spot.x, mapY: being.mapY ?? spot.y }
    }))
  }, [beings, onChangeBeings, grid.size])

  useEffect(() => {
    const listen = (event: Event) => {
      const ping = (event as CustomEvent).detail?.data
      if (ping?.x != null && ping.y != null) setPings(current => [...current, { ...ping, startTime: Date.now() }])
    }
    window.addEventListener('vtp:map_ping', listen)
    return () => window.removeEventListener('vtp:map_ping', listen)
  }, [])
  const clearPings = useCallback(() => setPings([]), [])

  const signal = (place: Point) => {
    const ping = { ...place, color: PING_COLOR, author: MASTER }
    setPings(current => [...current, { ...ping, startTime: Date.now() }])
    if (serverOnline) broadcast('map_ping', ping)
  }

  const announce = (text: string) => {
    window.dispatchEvent(new CustomEvent('vtp:log', { detail: text.replaceAll('*', '') }))
    if (serverOnline) broadcast('chat_message', { text, sender: MASTER })
  }

  const showSheet = async (being: MapBeing) => {
    const kind = getEntityKind(being)
    const record = kind && being.id != null ? await db[KIND_TABLES[kind]].get(being.id).catch(() => null) : null
    onOpenSheet(record ? { ...record, tableId: being.tableId, entityType: being.entityType, hp: being.hp ?? record.hp, effects: being.effects ?? [] } : being)
  }

  const placed = useMemo(() => beings.toSorted((a, b) => tokenScale(b.size) - tokenScale(a.size)), [beings])
  const onTelly = useMemo(() => {
    const lit = litCellsOnMap(map, beings)
    const party = beings.filter(being => getEntityKind(being) === 'hero')
    const sight = new Set(party.flatMap(hero => [...computeSight(hero, map, lit)]))
    return new Set(beings.filter(being => (
      getEntityKind(being) === 'hero' ? !telly?.hidesHeroes : isTokenVisible(being, map, sight, map.revealedCells)
    )).map(({ tableId }) => tableId))
  }, [beings, map, telly])
  const visible = telly ? placed.filter(({ tableId }) => onTelly.has(tableId)) : placed
  const markers = telly ? map.markers.filter(({ revealed }) => revealed) : map.markers

  const tools = useMapTools({
    map,
    beings: visible,
    settings,
    camera,
    onChange: change,
    onMove: (id, { x, y }) => onChangeBeings(current => moveWithRiders(current, id, x, y)),
    onSelect: id => {
      setSelectedId(id)
      if (id !== null) onFocus(id)
    },
    onSheet: being => void showSheet(being),
    onMenu: (being, point) => {
      const box = surfaceRef.current!.getBoundingClientRect()
      setMenu({ id: being.tableId, position: { x: point.x + box.left, y: point.y + box.top } })
    },
    onMarker: (place, marker) => setShown({ kind: 'marker', place, ...(marker ? { marker } : {}) }),
    onLabel: (place, index) => setShown({ kind: 'label', place, ...(index === undefined ? {} : { index }) }),
    onSignal: signal,
  })
  const { action, drag, area, measure, route } = tools

  const areaInPixels = useMemo(() => area && { ...area, radiusPx: area.radiusMeters / METERS_PER_SQUARE * grid.size }, [area, grid.size])
  const caught = useMemo(
    () => (areaInPixels ? beings.filter(being => isInArea(areaInPixels, placeOf(being), grid.size, tokenScale(being.size))) : []),
    [areaInPixels, beings, grid.size],
  )
  const caughtPlaces = useMemo(() => caught.map(placeOf), [caught])

  const targetLine = useMemo((): [Point, Point] | null => {
    const [from, to] = [selectedId, targetId].map(id => beings.find(({ tableId }) => tableId === id))
    return from && to && from !== to ? [placeOf(from), placeOf(to)] : null
  }, [beings, selectedId, targetId])

  const movement = useMemo(() => {
    const mover = drag && beings.find(({ tableId }) => tableId === drag.id)
    return mover ? { points: drag.stops, range: movementRange(getAttributeBonus(mover, 'dex')) } : null
  }, [drag, beings])

  const applyArea = ({ kind, amount, effect, tableIds, summary }: AreaOutcome) => {
    beings.filter(({ tableId }) => tableIds.includes(tableId)).forEach(being => {
      const hp = getCurrentHp(being)
      if (kind === 'damage') onUpdate(being.tableId, { hp: Math.max(0, hp - amount) })
      if (kind === 'heal') onUpdate(being.tableId, { hp: Math.min(getMaxHp(being), hp + amount) })
      if (kind === 'effect' && effect) onUpdate(being.tableId, { effects: [...(being.effects ?? []).filter(({ id }) => id !== effect.id), effect] })
    })
    announce(summary)
  }

  const optionsFor = (being: MapBeing): MenuOption[] => {
    const { tableId: id } = being
    const place = placeOf(being)
    const mounts = beings.filter(other => {
      const { x, y } = placeOf(other)
      return canMount(being, other) && Math.hypot(x - place.x, y - place.y) <= NEARBY_SQUARES * grid.size
    })
    return [
      { label: 'Ver ficha', action: () => void showSheet(being) },
      { label: 'Mudar a vida', action: () => setShown({ kind: 'life', id }) },
      { label: 'Condições e efeitos', action: () => setShown({ kind: 'conditions', id }) },
      { label: being.visionRadius ? `Visão: ${being.visionRadius} quadrados` : 'Definir a visão', action: () => setShown({ kind: 'sight', id }) },
      { label: targetId === id ? 'Desmarcar alvo' : 'Marcar como alvo', action: () => setTargetId(targetId === id ? null : id) },
      ...(being.mountId
        ? [{ label: 'Desmontar', action: () => onChangeBeings(current => setMount(current, id, null)) }]
        : mounts.map(mount => ({ label: `Montar em ${getEntityName(mount.name)}`, action: () => onChangeBeings(current => setMount(current, id, mount.tableId)) }))),
      { label: 'Tirar da mesa', isDanger: true, action: () => onChangeBeings(current => removeFromTable(current, id)) },
    ]
  }

  const saveLabel = (text: string) => {
    if (shown?.kind !== 'label') return
    const { place, index } = shown
    change(current => {
      const labels = [...current.textLabels]
      const old = index === undefined ? undefined : labels[index]
      const label = { color: '#FFFFFF', fontSize: 18, ...place, ...old, text }
      if (text) labels.splice(index ?? labels.length, 1, label)
      else if (index !== undefined) labels.splice(index, 1)
      return { ...current, textLabels: labels }
    })
  }

  const menuBeing = menu && beings.find(({ tableId }) => tableId === menu.id)
  const shownBeing = shown && 'id' in shown ? beings.find(({ tableId }) => tableId === shown.id) : undefined
  const squares = measure ? Math.hypot(measure[1].x - measure[0].x, measure[1].y - measure[0].y) / grid.size : 0
  const cursor = action === 'token' || action === 'pan' ? 'grabbing' : CURSORS[settings.tool] ?? 'crosshair'

  return (
    <div className={styles.page}>
      {headerSlot && createPortal(<MapList {...maps} />, headerSlot)}

      {hasTools && (
        <>
          <Toolbar
            map={map}
            settings={settings}
            onChange={change}
            onSettings={changes => setSettings(current => ({ ...current, ...changes }))}
            onClearArea={tools.clearArea}
            onDungeon={() => setShown({ kind: 'dungeon' })}
            onWeather={() => setShown({ kind: 'weather' })}
            onTelly={() => setShown({ kind: 'telly' })}
          />
          <div className="plate zoom-plate">
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => camera.zoomBy(1 / 1.2)} aria-label="Afastar" title="Afastar"><Glyph name="min" size={16} /></button>
            <span>{Math.round(view.zoom * 100)}%</span>
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => camera.zoomBy(1.2)} aria-label="Aproximar" title="Aproximar"><Glyph name="mais" size={16} /></button>
            <button type="button" className="btn btn-ghost btn-icon" onClick={camera.reset} aria-label="Voltar ao início do mapa" title="Voltar ao início do mapa"><Glyph name="renovar" size={16} /></button>
          </div>
        </>
      )}

      {hasTools && map.id > 0 && !map.imageData && !isHintGone && (
        <div className="plate map-empty">
          <h2>Esta mesa ainda não tem mapa</h2>
          <p className="text-muted">Escolha uma imagem ou deixe o VTT sortear uma masmorra. A grade já funciona sem imagem.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <PictureInput className="btn btn-primary" onPick={imageData => change({ imageData })}>Escolher imagem</PictureInput>
            <button type="button" className="btn btn-secondary" onClick={() => setShown({ kind: 'dungeon' })}>Gerar masmorra</button>
            <button type="button" className="btn btn-ghost" onClick={() => setIsHintGone(true)}>Agora não</button>
          </div>
        </div>
      )}

      {telly && (
        <div className={styles.telly}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShown({ kind: 'telly' })}>Ajustar tamanho</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setMapOnly(false)}>Sair do modo TV</button>
        </div>
      )}

      <div ref={surfaceRef} data-testid="map-surface" className={styles.surface} style={{ cursor }} {...tools.handlers}>
        <div
          className={styles.world}
          style={{
            width: MAP_WIDTH,
            height: MAP_HEIGHT,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            ...(map.imageData ? { backgroundImage: `url(${map.imageData})` } : {}),
          }}
        >
          {grid.show && (
            <div
              className={styles.grid}
              style={{
                opacity: grid.opacity,
                backgroundImage: `linear-gradient(to right, ${grid.color} ${grid.lineWidth}px, transparent ${grid.lineWidth}px), linear-gradient(to bottom, ${grid.color} ${grid.lineWidth}px, transparent ${grid.lineWidth}px)`,
                backgroundSize: `${grid.size}px ${grid.size}px`,
                backgroundPosition: `${grid.offsetX}px ${grid.offsetY}px`,
              }}
            />
          )}
          {map.fogEnabled && <FogCover grid={grid} walls={walls} revealed={map.revealedCells} tokens={beings} isOpaque={telly !== null} />}
          {(map.drawPaths.length > 0 || walls.length > 0) && <Drawings paths={map.drawPaths} walls={walls} />}
          {map.textLabels.map(({ x, y, text, color, fontSize }, index) => <span key={`${index}-${text}`} className={styles.label} style={{ left: x, top: y, color, fontSize }}>{text}</span>)}
          {markers.map(marker => {
            const { icon, color } = getMarkerType(marker.type)
            return (
              <button
                key={marker.id}
                type="button"
                className={styles.marker}
                style={{ left: marker.x, top: marker.y, '--marker': color } as CSSProperties}
                title={marker.description}
                onClick={event => { if (event.detail === 0) setShown({ kind: 'marker', place: marker, marker }) }}
              >
                <span><Glyph name={icon} size={16} /></span>
                <span>{marker.title}{marker.dc != null && ` (${marker.dc})`}</span>
              </button>
            )
          })}
          {visible.map(being => (
            <Token
              key={being.tableId}
              being={being}
              gridSize={grid.size}
              isHeld={drag?.id === being.tableId}
              isSelected={selectedId === being.tableId}
              showsSight={map.fogEnabled && !telly}
            />
          ))}
        </div>

        <Intent size={size} view={view} gridSize={grid.size} path={tools.path} wall={tools.wall} measure={measure} route={route && route.path.length > 1 ? route.path : null} target={targetLine} area={area} caught={caughtPlaces} movement={movement} />
        {map.weather !== 'none' && <WeatherLayer weather={map.weather} size={size} />}
        {pings.length > 0 && <PingLayer pings={pings} size={size} view={view} onFinish={clearPings} />}
        {tools.brushAt && (
          <div
            className={styles.brush}
            style={{
              left: tools.brushAt.x,
              top: tools.brushAt.y,
              width: settings.brush * grid.size * view.zoom,
              height: settings.brush * grid.size * view.zoom,
              borderColor: settings.tool === 'fog_reveal' ? '#9bbf74' : '#e4573d',
            }}
          />
        )}
      </div>

      {measure && (
        <div className={`plate ${styles.reading}`} role="status">
          {inMeters(squares * METERS_PER_SQUARE)}, {squares.toFixed(1).replace('.', ',')} quadrados
          {route && (route.found ? `. Pelo caminho livre: ${inMeters(route.distanceMeters)}` : '. Sem caminho livre')}
        </div>
      )}
      {area && <button type="button" className={`btn btn-primary ${styles.resolve}`} onClick={() => setShown({ kind: 'area' })}><Glyph name="raio" size={16} /> Resolver efeito da área</button>}

      {menu && menuBeing && <ContextMenu position={menu.position} options={optionsFor(menuBeing)} onClose={() => setMenu(null)} />}

      {shown?.kind === 'life' && shownBeing && <LifeWindow being={shownBeing} onSave={hp => onUpdate(shownBeing.tableId, { hp })} onClose={close} />}
      {shown?.kind === 'sight' && shownBeing && <SightWindow being={shownBeing} onSave={sight => onUpdate(shownBeing.tableId, sight)} onClose={close} />}
      {shown?.kind === 'conditions' && shownBeing && <Conditions beings={beings} firstId={shownBeing.tableId} onUpdate={onUpdate} onAnnounce={announce} onClose={close} />}
      {shown?.kind === 'marker' && (
        <MarkerWindow
          {...shown}
          onSave={marker => change(current => ({ ...current, markers: [...current.markers.filter(({ id }) => id !== marker.id), marker] }))}
          onDelete={id => change(current => ({ ...current, markers: current.markers.filter(marker => marker.id !== id) }))}
          onClose={close}
        />
      )}
      {shown?.kind === 'label' && <LabelWindow text={map.textLabels[shown.index ?? -1]?.text ?? ''} onSave={saveLabel} onClose={close} />}
      {shown?.kind === 'weather' && <WeatherWindow weather={map.weather} onWeather={weather => change({ weather })} onAnnounce={announce} onClose={close} />}
      {shown?.kind === 'telly' && (
        <TellyWindow
          gridSize={grid.size}
          onStart={({ zoom, hidesHeroes }) => {
            camera.zoomTo(zoom)
            setTelly({ hidesHeroes })
            setMapOnly(true)
          }}
          onClose={close}
        />
      )}
      {shown?.kind === 'dungeon' && (
        <DungeonGenerator
          mapSize={Math.min(MAP_WIDTH, MAP_HEIGHT)}
          cell={grid.size}
          loadCreatures={() => db.creatures.toArray()}
          onGenerate={dungeon => {
            setIsHintGone(true)
            camera.fit(dungeon.walls.flatMap(({ x1, y1, x2, y2 }) => [{ x: x1, y: y1 }, { x: x2, y: y2 }]))
            change(current => placeDungeon(current, dungeon))
          }}
          onClose={close}
        />
      )}
      {shown?.kind === 'area' && areaInPixels && (
        <AreaAttack
          targets={caught.map(entity => ({ entity, metersToLeave: distanceToLeave(areaInPixels, placeOf(entity), grid.size) }))}
          onApply={applyArea}
          onClose={close}
        />
      )}
    </div>
  )
}
