import { afterEach, describe, expect, it, vi } from 'vitest'
import { describeFreeRoll, rollFree } from './freeRoll.ts'

const roll = (...faces: number[]) => {
  const random = vi.spyOn(Math, 'random')
  for (const face of faces) random.mockReturnValueOnce((face - 1) / 20)
}

describe('rolagem livre', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('soma os dados e o bônus', () => {
    roll(5, 9)
    expect(rollFree({ count: 2, sides: 20, modifier: -1 })).toEqual({ formula: '2d20-1', raw: [5, 9], kept: [5, 9], result: 13 })
  })

  it('fica com o melhor na Vantagem e com o pior na Desvantagem', () => {
    roll(4, 20)
    const best = rollFree({ sides: 20, modifier: 2, mode: 'advantage' })
    expect(best).toMatchObject({ raw: [4, 20], kept: [20], result: 22, classification: { label: 'Crítico!' } })
    expect(describeFreeRoll('Mestre', best, 'Sorte')).toBe('**Mestre** rolou 1d20+2 (Vantagem), Sorte: [4, 20] = **22**, *Crítico!*')
    roll(4, 20)
    expect(rollFree({ sides: 20, mode: 'disadvantage' }).kept).toEqual([4])
  })
})
