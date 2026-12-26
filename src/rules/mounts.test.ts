import { describe, expect, it } from 'vitest'
import { canMount, moveWithRiders, removeFromTable, setMount } from './mounts.ts'
import { tokenScale } from './size.ts'

const horse = { tableId: 1, size: 'large', mapX: 100, mapY: 100 }
const rider = { tableId: 2, size: 'medio', mapX: 120, mapY: 100 }
const giant = { tableId: 3, size: 'Colossal', mapX: 200, mapY: 200 }

describe('montaria', () => {
  it('só aceita quem cabe em cima', () => {
    expect(canMount(rider, horse)).toBe(true)
    expect(canMount(giant, horse)).toBe(false)
    expect(canMount(horse, horse)).toBe(false)
    expect(canMount({ ...horse, size: 'medio' }, { ...rider, mountId: 1 })).toBe(false)
  })

  it('leva quem está montado e não mexe em mais ninguém', () => {
    const mounted = setMount([horse, rider, giant], 2, 1)
    const moved = moveWithRiders(mounted, 1, 300, 400)
    expect(moved.map(({ mapX, mapY }) => [mapX, mapY])).toEqual([[300, 400], [320, 400], [200, 200]])
    expect(moveWithRiders(moved, 1, 300, 400)).toBe(moved)
  })

  it('solta o cavaleiro quando a montaria sai da mesa', () => {
    expect(removeFromTable(setMount([horse, rider], 2, 1), 1)).toEqual([{ ...rider, mountId: null }])
  })
})

describe('tamanho no mapa', () => {
  it('entende o tamanho em português e em inglês', () => {
    expect(tokenScale('Médio')).toBe(1)
    expect(tokenScale(undefined)).toBe(1)
    expect(tokenScale('large')).toBe(tokenScale('grande'))
    expect(tokenScale('huge')).toBeGreaterThan(tokenScale('large'))
  })
})
