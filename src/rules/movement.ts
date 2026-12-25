const WORST_METERS = 4

export function movementRange(dexBonus: number) {
  return { sureMeters: WORST_METERS, bestMeters: Math.max(WORST_METERS, dexBonus * 4) }
}

export function shortMovement(d4: number, dexBonus: number): number {
  const { sureMeters: worst, bestMeters: best } = movementRange(dexBonus)
  if (d4 >= 4) return best
  if (d4 === 3) return Math.floor(best - worst / 2)
  if (d4 === 2) return Math.min(best, Math.ceil(worst + best / 2))
  return worst
}
