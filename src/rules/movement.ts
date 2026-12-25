const WORST_METERS = 4

export function movementRange(dexBonus: number) {
  return { sureMeters: WORST_METERS, bestMeters: Math.max(WORST_METERS, dexBonus * 4) }
}

export function shortMovement(d4: number, dexBonus: number): number {
  const { sureMeters, bestMeters } = movementRange(dexBonus)
  return d4 >= 3 ? bestMeters : sureMeters
}
