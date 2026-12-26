import { expect, it } from 'vitest'
import { readLuck } from './diceLuck.ts'

it('só chama de crítico o maior número do dado', () => {
  expect(readLuck('1d20', 20)).toBe('critical')
  expect(readLuck('1d20', 4)).toBeNull()
  expect(readLuck('d4', 4)).toBe('critical')
  expect(readLuck('d20', 1)).toBe('disaster')
})
