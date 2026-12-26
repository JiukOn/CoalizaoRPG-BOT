import { isCommonLoot, toInventoryItem } from '../../shared/utils/itemTypes.js'
import type { ThreatLevel } from './encounter.ts'
import type { BagItem, Item } from './equipment.ts'
import { randomInt, type Random } from './random.ts'

export interface Loot {
  money: number
  cells: number
  items: BagItem[]
}

const REWARD: Record<ThreatLevel, { multiplier: number, items: [number, number] }> = {
  trivial: { multiplier: 1, items: [1, 2] },
  moderate: { multiplier: 1.5, items: [1, 2] },
  challenging: { multiplier: 2.5, items: [2, 3] },
  deadly: { multiplier: 4, items: [2, 3] },
}

function pickSome<T>(list: T[], count: number, random: Random): T[] {
  const left = [...list]
  return Array.from({ length: Math.min(count, left.length) }, () => left.splice(randomInt(0, left.length - 1, random), 1)[0]!)
}

export function generateLoot(enemies: number, threat: ThreatLevel, catalog: Item[], random: Random = Math.random): Loot {
  const { multiplier, items: [least, most] } = REWARD[threat]
  return {
    money: Math.floor(randomInt(10, 24, random) * enemies * multiplier),
    cells: randomInt(1, 3, random) * enemies * (multiplier > 2 ? 2 : 1),
    items: pickSome(catalog.filter(isCommonLoot), randomInt(least, most, random), random).map(toInventoryItem) as BagItem[],
  }
}
