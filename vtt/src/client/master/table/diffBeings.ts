import type { MapBeing } from '../map/useMapTools.ts'

export interface BeingUpdate {
  id: string | number
  changes: Record<string, unknown>
}

export const keyOf = ({ tableId, id }: MapBeing): string | number => tableId || id || ''

export function diffBeings(previous: MapBeing[], next: MapBeing[]): BeingUpdate[] | null {
  if (previous.length !== next.length) return null
  const updates: BeingUpdate[] = []
  for (const [index, being] of next.entries()) {
    const old = previous[index]!
    if (old === being) continue
    if (keyOf(old) !== keyOf(being)) return null
    const [before, after] = [Object.entries(old), new Map(Object.entries(being))]
    if (before.some(([field, value]) => value !== undefined && after.get(field) === undefined)) return null
    const known = new Map(before)
    const changes = Object.fromEntries([...after].filter(([field, value]) => known.get(field) !== value))
    if (Object.keys(changes).length > 0) updates.push({ id: keyOf(being), changes })
  }
  return updates
}
