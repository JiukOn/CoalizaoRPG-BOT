import type { MapPatch, MapState } from '../rules/mapPatch.ts'
import type { GameState, Id, TableEntity } from './gameState.ts'
import { createMapImage } from './mapImage.ts'
import {
  viewEntityChanges, viewGameState, viewMapPatch, viewMapState, viewTurnChange, visibleKeysFor, type TurnChange,
} from './playerView.ts'

interface Player {
  ws: { readyState: number, send: (data: string) => void }
  characterId?: Id | null
}

interface Table {
  players: () => Iterable<Player>
  gameState: () => GameState | null
  mapState: () => MapState | null
}

const OPEN = 1

export type PlayerSync = ReturnType<typeof createPlayerSync>

export function createPlayerSync({ players, gameState, mapState }: Table) {
  const lastSeen = new WeakMap<object, string>()
  const mapImage = createMapImage()

  const linkImage = (fields: Record<string, unknown>): Record<string, unknown> => {
    if (!('imageData' in fields)) return fields
    const { imageData, ...others } = fields
    return { ...others, image: mapImage.publish(imageData) }
  }

  const viewMap = () => {
    const map = viewMapState(mapState())
    return map && linkImage(map)
  }

  const send = (player: Player, payload: object) => {
    if (player.ws.readyState === OPEN) player.ws.send(JSON.stringify(payload))
  }

  const look = (player: Player): Set<string> => visibleKeysFor(gameState(), mapState(), player.characterId)

  const viewState = (player: Player, visible = look(player)) => {
    lastSeen.set(player.ws, [...visible].join())
    return viewGameState(gameState(), player.characterId, visible)
  }

  const refreshIfSightChanged = (player: Player, visible: Set<string>): boolean => {
    if (lastSeen.get(player.ws) === [...visible].join()) return false
    send(player, { type: 'game_state', data: viewState(player, visible) })
    return true
  }

  const refreshAll = () => {
    if (!gameState()) return
    for (const player of players()) refreshIfSightChanged(player, look(player))
  }

  return {
    snapshot: (player: Player) => ({ gameState: viewState(player), mapState: viewMap() }),

    findImage: mapImage.find,

    sendState() {
      for (const player of players()) send(player, { type: 'game_state', data: viewState(player) })
    },

    sendMap() {
      const payload = { type: 'map_update', data: viewMap() }
      for (const player of players()) send(player, payload)
      refreshAll()
    },

    sendMapPatch(patch: MapPatch) {
      const visible = viewMapPatch(patch)
      const payload = { type: 'map_patch', data: { ...visible, fields: linkImage(visible.fields) } }
      for (const player of players()) send(player, payload)
      refreshAll()
    },

    sendEntityChanges({ key, entity }: { key: string, entity: TableEntity }, changes: Partial<TableEntity>, except: Player | null = null) {
      for (const player of players()) {
        const visible = look(player)
        if (refreshIfSightChanged(player, visible) || player === except || !visible.has(key)) continue
        const visibleChanges = viewEntityChanges(entity, changes, player.characterId)
        if (Object.keys(visibleChanges).length === 0) continue
        send(player, { type: 'entity_update', data: { id: key, changes: visibleChanges } })
      }
    },

    sendTurnChange(data: TurnChange) {
      for (const player of players()) {
        send(player, { type: 'turn_change', data: viewTurnChange(data, player.characterId, gameState(), look(player)) })
      }
    },
  }
}
