import type { Entity } from './entity.ts'
import { sizeRank } from './size.ts'

interface Placed extends Entity {
  mapX?: number | null
  mapY?: number | null
}

export function canMount(rider: Entity, mount: Entity): boolean {
  if (rider.tableId === mount.tableId || mount.mountId === rider.tableId) return false
  return sizeRank(mount.size) >= sizeRank(rider.size)
}

export function setMount<T extends Placed>(entities: T[], riderId: Entity['tableId'], mountId: Entity['mountId']): T[] {
  return entities.map(entity => (entity.tableId === riderId ? { ...entity, mountId } : entity))
}

export function moveWithRiders<T extends Placed>(entities: T[], id: Entity['tableId'], x: number, y: number): T[] {
  const mover = entities.find(({ tableId }) => tableId === id)
  if (!mover || (mover.mapX === x && mover.mapY === y)) return entities
  const moved = { x: x - (mover.mapX ?? x), y: y - (mover.mapY ?? y) }
  return entities.map(entity => {
    if (entity === mover) return { ...entity, mapX: x, mapY: y }
    if (entity.mountId !== id) return entity
    return { ...entity, mapX: (entity.mapX ?? x) + moved.x, mapY: (entity.mapY ?? y) + moved.y }
  })
}

export function removeFromTable<T extends Placed>(entities: T[], id: Entity['tableId']): T[] {
  return entities
    .filter(({ tableId }) => tableId !== id)
    .map(entity => (entity.mountId === id ? { ...entity, mountId: null } : entity))
}
