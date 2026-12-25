import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchTacticalPath } from '@shared/utils/pathfindingHelper.js'

describe('pathfindingHelper', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('computes zero distance for the same point', async () => {
    const result = await fetchTacticalPath({
      startX: 100,
      startY: 100,
      endX: 100,
      endY: 100,
      gridSize: 50,
      metersPerSquare: 1.5,
    })

    expect(result.found).toBe(true)
    expect(result.distanceMeters).toBe(0)
    expect(result.squares).toBe(0)
    expect(result.path.length).toBe(1)
  })

  it('falls back to linear path when fetch fails or engine is offline', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

    const result = await fetchTacticalPath({
      startX: 0,
      startY: 0,
      endX: 150,
      endY: 0,
      gridSize: 50,
      metersPerSquare: 1.5,
    })

    expect(result.found).toBe(true)
    expect(result.squares).toBe(3)
    expect(result.distanceMeters).toBe(4.5)
    expect(result.path.length).toBe(2)
  })

  it('processes valid A* path response from Python Engine API', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        found: true,
        path: [{ x: 25, y: 25 }, { x: 75, y: 25 }, { x: 125, y: 25 }],
        total_cost_cells: 2,
        total_distance_meters: 3,
      }),
    })

    const result = await fetchTacticalPath({
      startX: 25,
      startY: 25,
      endX: 125,
      endY: 25,
      gridSize: 50,
      metersPerSquare: 1.5,
    })

    expect(result.found).toBe(true)
    expect(result.squares).toBe(2)
    expect(result.distanceMeters).toBe(3.0)
    expect(result.path.length).toBe(3)
    expect(result.path[0]).toEqual({ x: 25, y: 25 })
    expect(result.path[1]).toEqual({ x: 75, y: 25 })
    expect(result.path[2]).toEqual({ x: 125, y: 25 })
  })
  it('calls the real engine route and sends the walls', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ found: false, path: [] }) })

    const result = await fetchTacticalPath({
      startX: 35,
      startY: 35,
      endX: 135,
      endY: 35,
      gridSize: 50,
      offsetX: 10,
      offsetY: 10,
      walls: [{ x1: 60, y1: 10, x2: 60, y2: 110, isDoor: true, doorState: 'locked' }],
    })

    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toBe('/api/engine/pathfinding/route')
    const body = JSON.parse(options.body)
    expect(body.start).toEqual({ x: 25, y: 25 })
    expect(body.walls).toEqual([{ x1: 50, y1: 0, x2: 50, y2: 100, is_door: true, door_state: 'locked' }])
    expect(result.found).toBe(false)
  })
})
