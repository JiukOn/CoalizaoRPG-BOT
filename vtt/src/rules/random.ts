export type Random = () => number

export function randomInt(min: number, max: number, random: Random): number {
  return min + Math.floor(random() * (max - min + 1))
}

export function pickOne<T>(list: readonly T[], random: Random): T | undefined {
  return list[Math.floor(random() * list.length)]
}

export function pickWeighted<K extends string>(weights: Record<K, number>, random: Random): K {
  const entries = Object.entries(weights) as [K, number][]
  let remaining = random() * entries.reduce((sum, [, weight]) => sum + weight, 0)
  for (const [key, weight] of entries) {
    remaining -= weight
    if (remaining < 0) return key
  }
  return entries[entries.length - 1]![0]
}
