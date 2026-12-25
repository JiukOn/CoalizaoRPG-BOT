import { afterEach, expect, it, vi } from 'vitest'
import { rollOpposed } from './opposed.ts'

const sides = [{ name: 'Aurelio', bonus: 3 }, { name: 'Chefe', bonus: 1 }] as const
const dice = (...values: number[]) => values.forEach(value => vi.spyOn(Math, 'random').mockReturnValueOnce((value - 0.5) / 20))

afterEach(() => vi.restoreAllMocks())

it.each([
  [[10, 10], 2, 'Aurelio'],
  [[5, 15], -8, 'Chefe'],
  [[8, 10], 0, null],
])('compara os dois lados com os dados %j', (rolls, margin, winner) => {
  dice(...rolls)
  expect(rollOpposed(...sides)).toMatchObject({ margin, winner })
})
