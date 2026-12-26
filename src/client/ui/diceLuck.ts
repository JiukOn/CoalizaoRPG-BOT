export type Luck = 'critical' | 'disaster' | null

export function readLuck(diceType: string, result: number): Luck {
  const sides = Number(/d(\d+)/i.exec(diceType)?.[1] ?? 20)
  if (result === sides) return 'critical'
  return result === 1 ? 'disaster' : null
}
