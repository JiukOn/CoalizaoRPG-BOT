import type { TableEntity } from '../protocol/messages.ts'
import { canMove } from '../rules/effects.ts'
import { getEntityKind } from '../rules/entity.ts'
import { clearNearDeathOnHeal, isUnconscious } from '../rules/nearDeath.ts'

export type { TableEntity }

export type Id = string | number

export interface GameState {
  order?: TableEntity[]
  round?: number
  currentIndex?: number
  isFighting?: boolean
  entityMap: Record<string, TableEntity>
}

type MaybeId = Id | null | undefined

const MOVEMENT = ['mapX', 'mapY']

export const isInBattle = (gameState: GameState | null) => Boolean(gameState?.isFighting)
export const listEntities = (gameState: GameState | null) => Object.values(gameState?.entityMap ?? {})
export const isHero = (entity: TableEntity) => getEntityKind(entity) === 'hero'
export const tableIdOf = ({ tableId, id }: TableEntity) => tableId ?? id

export function ownsEntity(characterId: MaybeId, entity: TableEntity | null | undefined): boolean {
  if (characterId == null || entity?.id == null) return false
  return String(entity.id) === String(characterId) && isHero(entity)
}

export function findOwnHero(gameState: GameState | null, characterId: MaybeId): TableEntity | undefined {
  return listEntities(gameState).find(entity => ownsEntity(characterId, entity))
}

export function findEntityKey(gameState: GameState | null, id: MaybeId): string | null {
  if (!gameState || id == null) return null
  const { entityMap } = gameState
  if (Object.hasOwn(entityMap, id)) return String(id)
  const isTarget = (entity: TableEntity | undefined) => String(entity?.tableId) === String(id) || String(entity?.id) === String(id)
  return Object.keys(entityMap).find(key => isTarget(entityMap[key])) ?? null
}

export function applyEntityChanges(gameState: GameState | null, id: MaybeId, changes: Partial<TableEntity>) {
  const key = findEntityKey(gameState, id)
  if (!gameState || key === null) return null
  const entity: TableEntity = { ...gameState.entityMap[key], ...clearNearDeathOnHeal(changes) }
  gameState.entityMap[key] = entity
  return { key, entity }
}

export function filterMovement(changes: Record<string, unknown>, entity: TableEntity | null | undefined): Partial<TableEntity> {
  if (isUnconscious(entity) || !canMove(entity)) return {}
  return Object.fromEntries(MOVEMENT.filter(key => Number.isFinite(changes[key])).map(key => [key, changes[key]]))
}
