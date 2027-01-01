import { expect, it } from 'vitest'
import { computeSight, isTokenVisible, litCellsOnMap } from '../rules/vision.ts'
import type { GameState } from './gameState.ts'
import { visibleKeysFor } from './playerView.ts'

it('vê exatamente as mesmas criaturas que o cálculo do mapa inteiro', () => {
  let seed = 7
  const pick = (limit: number) => (seed = seed * 48271 % 2147483647) % limit
  for (let round = 0; round < 60; round++) {
    const hero = { id: 'ana', classId: 'monk', mapX: pick(3000), mapY: pick(3000), visionRadius: pick(10), lightRadius: pick(6), visionCone: round % 3 === 0, visionAngle: pick(360) }
    const others = Array.from({ length: 40 }, (_, index) => [`${index + 2}`, { id: `c${index}`, entityType: 'creature', mapX: pick(3200) - 100, mapY: pick(3200) - 100, lightRadius: index % 9 === 0 ? 4 : 0 }])
    const entityMap = { 1: hero, ...Object.fromEntries(others) } as GameState['entityMap']
    const map = {
      fogEnabled: true,
      gridConfig: { size: 50, offsetX: pick(50), offsetY: pick(50) },
      wallSegments: Array.from({ length: 60 }, () => ({ x1: pick(3000), y1: pick(3000), x2: pick(3000), y2: pick(3000), isOneWay: pick(5) === 0, isDoor: pick(4) === 0, doorState: pick(2) ? 'open' : 'closed' })),
      lightSources: Array.from({ length: 10 }, () => ({ x: pick(3000), y: pick(3000), radius: pick(9) })),
      revealedCells: Array.from({ length: 50 }, () => `${pick(60)},${pick(60)}`),
    }
    const sight = computeSight(hero, map, litCellsOnMap(map, Object.values(entityMap)))
    const revealed = new Set(map.revealedCells)
    const expected = Object.keys(entityMap).filter(key => key === '1' || isTokenVisible(entityMap[key]!, map, sight, revealed))
    expect([...visibleKeysFor({ entityMap }, map, 'ana')]).toEqual(expected)
  }
})
