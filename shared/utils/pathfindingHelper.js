import { MAP_WIDTH, MAP_HEIGHT } from '../../src/rules/vision.ts'

export async function fetchTacticalPath({
  startX,
  startY,
  endX,
  endY,
  gridSize = 50,
  offsetX = 0,
  offsetY = 0,
  walls = [],
  metersPerSquare = 1.5,
}) {
  const cellOf = (x, y) => [Math.floor((x - offsetX) / gridSize), Math.floor((y - offsetY) / gridSize)]
  const [startCol, startRow] = cellOf(startX, startY)
  const [endCol, endRow] = cellOf(endX, endY)

  if (startCol === endCol && startRow === endRow) {
    return { found: true, source: 'local', path: [{ x: startX, y: startY }], distanceMeters: 0, squares: 0 }
  }

  try {
    const res = await fetch('/api/engine/pathfinding/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        start: { x: Math.round(startX - offsetX), y: Math.round(startY - offsetY) },
        goal: { x: Math.round(endX - offsetX), y: Math.round(endY - offsetY) },
        grid_size: Math.round(gridSize),
        map_width: MAP_WIDTH,
        map_height: MAP_HEIGHT,
        max_steps: 2000,
        walls: walls.map(w => ({
          x1: w.x1 - offsetX,
          y1: w.y1 - offsetY,
          x2: w.x2 - offsetX,
          y2: w.y2 - offsetY,
          is_door: Boolean(w.isDoor),
          door_state: w.doorState || 'closed',
        })),
      }),
    })

    if (res.ok) {
      const data = await res.json()
      if (!data.found) {
        return { found: false, source: 'engine', path: [], distanceMeters: 0, squares: 0 }
      }
      const squares = data.total_cost_cells
      return {
        found: true,
        source: 'engine',
        path: data.path.map(p => ({ x: p.x + offsetX, y: p.y + offsetY })),
        distanceMeters: +(squares * metersPerSquare).toFixed(1),
        squares,
      }
    }
  } catch (err) {
    console.warn('[Pathfinding] Motor offline, usando linha reta:', err.message)
  }

  const dx = endX - startX
  const dy = endY - startY
  const distPixels = Math.hypot(dx, dy)
  const squares = Math.round(distPixels / gridSize)
  const distanceMeters = +(squares * metersPerSquare).toFixed(1)

  return {
    found: true,
    source: 'local',
    path: [
      { x: startX, y: startY },
      { x: endX, y: endY },
    ],
    distanceMeters,
    squares,
  }
}
