import { useState } from 'react'

export function useExplored(place: string, sight: Set<string>): Set<string> {
  const [memory, setMemory] = useState({ place, cells: sight })
  const isSamePlace = memory.place === place
  if (isSamePlace && [...sight].every(cell => memory.cells.has(cell))) return memory.cells
  const cells = isSamePlace ? new Set([...memory.cells, ...sight]) : sight
  setMemory({ place, cells })
  return cells
}
