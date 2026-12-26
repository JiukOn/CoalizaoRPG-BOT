import { expect, it } from 'vitest'
import { getReadingTime } from './dialogue.ts'

it('deixa a fala longa mais tempo na tela', () => {
  expect(getReadingTime('Olá.')).toBe(8000)
  expect(getReadingTime('a'.repeat(400))).toBe(33_000)
})
