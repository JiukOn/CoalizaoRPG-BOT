import { describe, expect, it } from 'vitest'
import { applyMapPatch, diffMap } from './mapPatch.ts'

describe('trechos do mapa', () => {
  const walls = [{ x1: 0, y1: 0, x2: 10, y2: 0 }]
  const before = { imageData: 'imagem', wallSegments: walls, markers: [1], revealedCells: new Set(['0,0', '1,0']) }

  it('manda só as células que mudaram', () => {
    const patch = diffMap(before, { ...before, revealedCells: new Set(['1,0', '2,0']) })
    expect(patch).toEqual({ fields: {}, revealed: ['2,0'], hidden: ['0,0'] })
    expect(diffMap(before, { ...before })).toBeNull()
  })

  it('chega ao mesmo mapa depois de aplicar, mesmo quando um campo some', () => {
    const next = { imageData: 'outra', wallSegments: walls, revealedCells: ['5,5'] }
    const patch = diffMap(before, next)
    expect(patch?.fields).toEqual({ imageData: 'outra', markers: null })
    expect(applyMapPatch({ ...before }, patch!)).toEqual({ ...next, markers: null })
  })
})
