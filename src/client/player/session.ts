import type { Entity } from '../../rules/entity.ts'
import type { Item } from '../../rules/equipment.ts'
import type { MapPatch, MapState } from '../../rules/mapPatch.ts'
import { applyMapPatch } from '../../rules/mapPatch.ts'
import type { MapEntity, PlayerMapData } from './map/scene.ts'

export interface BagEntry extends Item {
  id: string
  name?: string
  weight?: number
  quantity?: number
  cost?: number
}

export interface TableEntity extends Entity, MapEntity {
  surname?: string
  class?: string
  enr?: number
  inventory?: BagEntry[]
  money?: number
  credits?: number
  ouris?: number
  stylePoint?: boolean
  creativityPoint?: boolean
}

export interface TurnEntry {
  id: string | number
  name: string
  initiativeTotal?: number | null
}

export interface Quest {
  id: string | number
  title: string
  description?: string
  status?: string
  rewardXp?: number
  rewardGold?: number
  objectives?: { id: string | number, text: string, completed?: boolean }[]
}

export interface GameSnapshot {
  order?: TurnEntry[]
  round?: number
  currentIndex?: number
  entityMap?: Record<string, TableEntity>
}

export interface TableSnapshot {
  gameState?: GameSnapshot | null
  mapState?: PlayerMapData | null
  quests?: Quest[]
  notes?: string
}

export interface PlayerSession extends TableSnapshot {
  ws: WebSocket
  wsUrl: string
  playerId: string
  playerName: string
  characterId: string | number | null
  characterPassword?: string
  resumeToken?: string
  campaignCode: string
}

export interface TableState {
  order: TurnEntry[]
  round: number
  currentIndex: number
  entityMap: Record<string, TableEntity>
  mapData: PlayerMapData | null
  quests: Quest[]
  weather: string
}

export type TableChange =
  | { type: 'resync', snapshot: TableSnapshot }
  | { type: 'game_state', data?: GameSnapshot | null }
  | { type: 'turn_change', data: GameSnapshot }
  | { type: 'entity_update', data: { id: string | number, changes: Partial<TableEntity> } }
  | { type: 'map_update', data: PlayerMapData | null }
  | { type: 'map_patch', data: MapPatch }
  | { type: 'quest_update', quests: Quest[] }
  | { type: 'weather_change', weather: string }

const openGame = (game?: GameSnapshot | null) => ({
  order: game?.order ?? [],
  round: game?.round ?? 1,
  currentIndex: game?.currentIndex ?? 0,
  entityMap: game?.entityMap ?? {},
})

export function openTable({ gameState, mapState, quests }: TableSnapshot): TableState {
  return { ...openGame(gameState), mapData: mapState ?? null, quests: quests ?? [], weather: 'none' }
}

export function changeTable(state: TableState, change: TableChange): TableState {
  switch (change.type) {
    case 'resync':
      return { ...openTable(change.snapshot), weather: state.weather }
    case 'game_state':
      return { ...state, ...openGame(change.data) }
    case 'turn_change': {
      const { order = state.order, round = state.round, currentIndex = state.currentIndex } = change.data
      return { ...state, order, round, currentIndex }
    }
    case 'entity_update': {
      const { id, changes } = change.data
      return { ...state, entityMap: { ...state.entityMap, [id]: { ...state.entityMap[id], ...changes } } }
    }
    case 'map_update':
      return { ...state, mapData: change.data }
    case 'map_patch':
      if (!state.mapData) return state
      return { ...state, mapData: applyMapPatch(state.mapData as unknown as MapState, change.data) as unknown as PlayerMapData }
    case 'quest_update':
      return { ...state, quests: change.quests }
    case 'weather_change':
      return { ...state, weather: change.weather }
  }
}

export function findMyHero(entityMap: Record<string, TableEntity>, session: Pick<PlayerSession, 'characterId' | 'playerId' | 'playerName'>): TableEntity | null {
  const entities = Object.values(entityMap)
  const wanted = session.playerName.trim().toLowerCase()
  const isNamed = ({ name = '', surname }: TableEntity) => [name, `${name} ${surname ?? ''}`.trim()].some(text => text.toLowerCase() === wanted)
  return entities.find(entity => session.characterId !== null && String(entity.id) === String(session.characterId))
    ?? entities.find(entity => entity.tableId === session.playerId)
    ?? entities.find(isNamed)
    ?? null
}

export const tableIdOf = (entity: MapEntity) => entity.tableId ?? entity.id ?? ''
