import { toInventoryList } from '../rules/items.ts'
import type { MapPatch, MapState } from '../rules/mapPatch.ts'
import { isHidden } from '../rules/stealth.ts'
import { getI18nText } from '../rules/text.ts'
import { cellAt, computeSight, isTokenVisible, litCellsOnMap, type VisionMap } from '../rules/vision.ts'
import { findEntityKey, findOwnHero, isHero, ownsEntity, tableIdOf, type GameState, type Id, type TableEntity } from './gameState.ts'

type Viewer = Id | null | undefined

export interface TurnChange {
  order?: TableEntity[]
  round?: number
  currentIndex?: number
  currentEntityName?: unknown
}

const PUBLIC_FIELDS = [
  'id', 'tableId', 'entityType', 'type', 'size',
  'avatar', 'tokenImage', 'imagePath', 'color',
  'mapX', 'mapY', 'elevation', 'mountId', 'riderIds',
  'conditions', 'auras', 'stealth',
  'lightRadius', 'lightColor',
  'initiative', 'initiativeRoll', 'initiativeBonus', 'initiativeTotal',
]
const PUBLIC_HERO_FIELDS = [...PUBLIC_FIELDS, 'hp', 'maxHp', 'level', 'classId', 'nearDeath']
const HIDDEN_NAME = 'Oculto'

function pick(source: TableEntity, fields: string[]): TableEntity {
  return Object.fromEntries(fields.filter(field => source[field] !== undefined).map(field => [field, source[field]]))
}

export function viewEntity(entity: TableEntity, viewer: Viewer): TableEntity {
  const name = getI18nText(entity.name)
  if (ownsEntity(viewer, entity)) {
    const own: TableEntity = { ...entity, name, inventory: toInventoryList(entity.inventory) }
    delete own.password
    return own
  }
  return {
    ...pick(entity, isHero(entity) ? PUBLIC_HERO_FIELDS : PUBLIC_FIELDS),
    name,
    ...(entity.surname ? { surname: entity.surname } : {}),
  }
}

export function visibleKeysFor(gameState: GameState | null, mapState: MapState | null, viewer: Viewer): Set<string> {
  const entries = Object.entries(gameState?.entityMap ?? {}).filter(([, entity]) => isHero(entity) || !isHidden(entity))
  const map = mapState as VisionMap | null
  if (!map?.fogEnabled) return new Set(entries.map(([key]) => key))
  const { gridConfig: grid } = map
  const revealed = new Set(map.revealedCells ?? [])
  const occupied = grid ? entries.filter(([, entity]) => !isHero(entity)).map(([, { mapX, mapY }]) => cellAt(mapX ?? 0, mapY ?? 0, grid)) : []
  const wanted = new Set(occupied.filter(cell => !revealed.has(cell)))
  const lit = litCellsOnMap(map, entries.map(([, entity]) => entity), wanted)
  const sight = computeSight(findOwnHero(gameState, viewer), map, lit, wanted)
  return new Set(entries.filter(([, entity]) => isHero(entity) || isTokenVisible(entity, map, sight, revealed)).map(([key]) => key))
}

function viewOrder(order: TableEntity[], viewer: Viewer, gameState: GameState | null, visible: Set<string>): TableEntity[] {
  return order.map((entry, index) => {
    const key = findEntityKey(gameState, tableIdOf(entry))
    return key !== null && !visible.has(key) ? { id: `oculto-${index}`, name: HIDDEN_NAME } : viewEntity(entry, viewer)
  })
}

export function viewGameState(gameState: GameState | null, viewer: Viewer, visible = visibleKeysFor(gameState, null, viewer)) {
  if (!gameState) return null
  const { order = [], round = 1, currentIndex = 0, entityMap } = gameState
  return {
    order: viewOrder(order, viewer, gameState, visible),
    round: round || 1,
    currentIndex,
    entityMap: Object.fromEntries(Object.entries(entityMap).filter(([key]) => visible.has(key)).map(([key, entity]) => [key, viewEntity(entity, viewer)])),
  }
}

export function viewTurnChange(turn: TurnChange, viewer: Viewer, gameState: GameState | null, visible: Set<string>): TurnChange {
  if (!turn.order) return turn
  const order = viewOrder(turn.order, viewer, gameState, visible)
  return { ...turn, order, currentEntityName: order[turn.currentIndex ?? 0]?.name ?? '' }
}

function onlyRevealed(markers: unknown) {
  return (Array.isArray(markers) ? markers : []).filter(marker => marker.revealed === true)
}

export function viewMapState(map: MapState | null): MapState | null {
  return map && { ...map, markers: onlyRevealed(map.markers) }
}

export function viewMapPatch(patch: MapPatch): MapPatch {
  if (!('markers' in patch.fields)) return patch
  return { ...patch, fields: { ...patch.fields, markers: onlyRevealed(patch.fields.markers) } }
}

export function viewEntityChanges(entity: TableEntity, changes: Partial<TableEntity>, viewer: Viewer): Partial<TableEntity> {
  const view = viewEntity(entity, viewer)
  return Object.fromEntries(Object.keys(changes).filter(key => Object.hasOwn(view, key)).map(key => [key, view[key]]))
}
