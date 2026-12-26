import { expect, it } from 'vitest'
import { createAttemptLimit } from './attempts.ts'

it('bloqueia depois do limite e libera quando o minuto passa', () => {
  let clock = 0
  const limit = createAttemptLimit(2, () => clock)
  limit.fail('ana')
  expect(limit.isBlocked('ana')).toBe(false)
  limit.fail('ana')
  expect(limit.isBlocked('ana')).toBe(true)
  expect(limit.isBlocked('lina')).toBe(false)
  clock = 60_000
  expect(limit.isBlocked('ana')).toBe(false)
})
