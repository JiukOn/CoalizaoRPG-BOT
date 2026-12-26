const RANKS: Record<string, number> = {
  tiny: 1, minusculo: 1,
  small: 2, pequeno: 2,
  medium: 3, medio: 3,
  large: 4, grande: 4,
  huge: 5, enorme: 5,
  colossal: 6,
  world: 7, mundial: 7,
}
const MEDIUM = 3
const SCALES = [1, 0.6, 0.75, 1, 1.5, 2, 2.5, 3]

export function sizeRank(size: unknown): number {
  const key = String(size ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  return RANKS[key] ?? MEDIUM
}

export function tokenScale(size: unknown): number {
  return SCALES[sizeRank(size)]!
}
