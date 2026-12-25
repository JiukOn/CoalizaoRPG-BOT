import { findEntityKey, visibleKeysFor } from '../../shared/utils/sessionRules.js'
import type { ActionLine, PlayerAction, RestReport } from '../protocol/playerActions.ts'
import type { Entity } from '../rules/entity.ts'
import type { BagItem } from '../rules/equipment.ts'
import type { MapState } from '../rules/mapPatch.ts'
import type { Catalog } from './catalog.ts'
import type { GameState } from './playerSync.ts'

export type Hero = Entity & {
  name: string
  hp: number
  maxHp: number
  enr: number
  maxEnr: number
  inventory: BagItem[]
  mapX?: number
  mapY?: number
  stylePoint?: boolean
  creativityPoint?: boolean
}

export type ActionOf<K extends PlayerAction['kind']> = Extract<PlayerAction, { kind: K }>

export interface Player {
  playerName: string
  playerId?: string
  characterId?: string | number | null
}

export interface Table {
  gameState: GameState | null
  mapState: MapState | null
  catalog: Catalog
}

export interface Context extends Table {
  hero: Hero
  playerName: string
  characterId: Player['characterId']
}

export interface Outcome {
  lines: ActionLine[]
  changes?: Partial<Hero>
  rest?: RestReport
  secret?: string
  masterOnly?: boolean
  event?: { summary: string; attacker: string; defender: string }
}

export type Resolution = Outcome | { refusal: string }

export const bold = (name: string) => `**${name}**`

export function findTarget({ gameState, mapState, characterId }: Context, targetId: string | number | null | undefined) {
  const key = findEntityKey(gameState, targetId)
  if (key == null || !visibleKeysFor(gameState, mapState, characterId).has(key)) return null
  return gameState!.entityMap![key] as unknown as Hero
}
