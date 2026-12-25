/**
 * Calculates Euclidean distance and grid count between two points
 * @param {number} x1 Start X (grid cells or pixels)
 * @param {number} y1 Start Y
 * @param {number} x2 End X
 * @param {number} y2 End Y
 * @param {number} gridScale Meters per grid cell (default: 1.5m)
 * @returns {{ distanceCells: number, distanceMeters: number, formatted: string }}
 */
export function calculateRouteDistance(x1, y1, x2, y2, gridScale = 1.5) {
  const dx = x2 - x1
  const dy = y2 - y1
  const distanceCells = Math.round(Math.sqrt(dx * dx + dy * dy) * 10) / 10
  const distanceMeters = Math.round(distanceCells * gridScale * 10) / 10

  return {
    distanceCells,
    distanceMeters,
    formatted: `${distanceMeters}m (${distanceCells}q)`,
  }
}
