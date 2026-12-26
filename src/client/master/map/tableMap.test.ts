import { describe, expect, it } from 'vitest'
import { brushCells, emptyMap, eraseAt, openMap, paintCells, straighten, storeMap, turnDoorAt } from './tableMap.ts'

const grid = { size: 50 }
const map = openMap({ ...emptyMap('Teste'), id: 1 })

describe('mapa da mesa', () => {
  it('guarda e reabre sem perder nada, mesmo um mapa antigo e incompleto', () => {
    const explored = { ...map, revealedCells: new Set(['1,2']), weather: 'rain' }
    expect(openMap(storeMap(explored))).toEqual(explored)
    expect(openMap({ id: 2 })).toMatchObject({ id: 2, markers: [], weather: 'none' })
  })

  it('endireita a parede de 45 em 45 graus', () => {
    const end = straighten({ x: 0, y: 0 }, { x: 100, y: 8 })
    expect(end.y).toBeCloseTo(0)
    expect(end.x).toBeCloseTo(Math.hypot(100, 8))
  })

  it('apaga a parede tocada em qualquer ponto e deixa o resto', () => {
    const wall = { x1: 0, y1: 0, x2: 400, y2: 0 }
    const far = { x1: 0, y1: 300, x2: 400, y2: 300 }
    const erased = eraseAt({ ...map, wallSegments: [wall, far] }, { x: 380, y: 5 })
    expect(erased.wallSegments).toEqual([far])
    expect(erased.markers).toBe(map.markers)
  })

  it('gira a porta entre fechada, aberta e trancada', () => {
    const door = { x1: 0, y1: 0, x2: 50, y2: 0, isDoor: true, doorState: 'closed' }
    const opened = turnDoorAt([door], { x: 25, y: 5 })
    expect(opened?.[0]?.doorState).toBe('open')
    expect(turnDoorAt([door], { x: 200, y: 5 })).toBeNull()
  })
})

describe('pincel da névoa', () => {
  it('pega o quadrado sob o cursor mesmo no canto', () => {
    expect(brushCells({ x: 99, y: 99 }, { x: 99, y: 99 }, 1, grid)).toEqual(['1,1'])
  })

  it('não deixa falhas quando o cursor anda depressa', () => {
    const cells = brushCells({ x: 25, y: 25 }, { x: 425, y: 25 }, 1, grid)
    expect(cells).toEqual(expect.arrayContaining(['0,0', '1,0', '2,0', '3,0', '4,0', '5,0', '6,0', '7,0', '8,0']))
  })

  it('não cria um mapa novo quando nada muda', () => {
    const revealed = new Set(['0,0'])
    expect(paintCells(revealed, ['0,0'], true)).toBe(revealed)
    expect([...paintCells(revealed, ['0,0'], false)]).toEqual([])
  })
})
