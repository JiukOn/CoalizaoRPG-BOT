export interface MapPatch {
  fields: Record<string, unknown>
  revealed: string[]
  hidden: string[]
}

export type MapState = Record<string, unknown> & { revealedCells?: Iterable<string> | null }

export function diffMap(previous: MapState, next: MapState): MapPatch | null {
  const fields: Record<string, unknown> = {}
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (key !== 'revealedCells' && previous[key] !== next[key]) fields[key] = next[key] ?? null
  }
  const before = new Set(previous.revealedCells || [])
  const after = new Set(next.revealedCells || [])
  const revealed = [...after].filter(cell => !before.has(cell))
  const hidden = [...before].filter(cell => !after.has(cell))
  if (!Object.keys(fields).length && !revealed.length && !hidden.length) return null
  return { fields, revealed, hidden }
}

export function applyMapPatch(map: MapState, { fields, revealed, hidden }: MapPatch): MapState {
  const cells = new Set(map.revealedCells || [])
  for (const cell of revealed) cells.add(cell)
  for (const cell of hidden) cells.delete(cell)
  return { ...map, ...fields, revealedCells: [...cells] }
}
