import { describe, expect, it } from 'vitest'
import { calculateCover } from './cover.ts'

const attacker = { x: 0, y: 0 }
const defender = { x: 100, y: 0 }
const wall = { x1: 50, y1: -50, x2: 50, y2: 150 }

describe('cobertura', () => {
  it('vai de nenhuma a total conforme a parede tapa o alvo', () => {
    expect(calculateCover(attacker, defender, [], 20).coverType).toBe('none')
    expect(calculateCover(attacker, defender, [{ ...wall, y1: 0.5 }], 20).coverType).toBe('half')
    expect(calculateCover(attacker, defender, [wall], 20).coverType).toBe('total')
  })

  it('não conta porta aberta', () => {
    expect(calculateCover(attacker, defender, [{ ...wall, isDoor: true, doorState: 'open' }], 20).coverType).toBe('none')
  })
})
