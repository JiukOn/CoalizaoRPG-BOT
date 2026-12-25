import { describe, expect, it } from 'vitest'
import { findRoute } from './pathfinding.ts'

const grid = { size: 50 }

describe('rota no mapa', () => {
  it('mede quadrados e metros, com a grade deslocada', () => {
    const route = findRoute({ x: 35, y: 35 }, { x: 135, y: 35 }, { size: 50, offsetX: 10, offsetY: 10 })
    expect(route).toMatchObject({ found: true, squares: 2, distanceMeters: 3 })
    expect(route.path).toEqual([{ x: 35, y: 35 }, { x: 85, y: 35 }, { x: 135, y: 35 }])
    expect(findRoute({ x: 10, y: 10 }, { x: 20, y: 20 }, grid)).toMatchObject({ found: true, squares: 0 })
  })

  it('contorna paredes e não passa pela quina onde duas se encontram', () => {
    const walls = [{ x1: 50, y1: 0, x2: 50, y2: 50 }, { x1: 50, y1: 50, x2: 50, y2: 100 }]
    const route = findRoute({ x: 25, y: 25 }, { x: 75, y: 75 }, grid, walls)
    expect(route.found).toBe(true)
    expect(route.squares).toBeGreaterThan(2)
  })

  it('só atravessa porta aberta', () => {
    const room = [
      { x1: 0, y1: 100, x2: 100, y2: 100 },
      { x1: 100, y1: 0, x2: 100, y2: 100, isDoor: true, doorState: 'locked' },
    ]
    const target = { x: 175, y: 75 }
    expect(findRoute({ x: 25, y: 25 }, target, grid, room).found).toBe(false)
    room[1]!.doorState = 'open'
    expect(findRoute({ x: 25, y: 25 }, target, grid, room)).toMatchObject({ found: true, squares: 3 })
  })
})
