import { describe, expect, it } from 'vitest'
import { coverMap } from '../../rules/mapImage.ts'
import { MAP_HEIGHT, MAP_WIDTH } from '../../rules/vision.ts'
import { centerOn, toMap, zoomAround } from './view.ts'

describe('janela do mapa', () => {
  it('aproxima sem tirar do lugar o ponto sob o cursor', () => {
    const cursor = { x: 300, y: 200 }
    const before = { x: -40, y: 25, zoom: 1 }
    const after = zoomAround(before, cursor, 2.5)
    expect(after.zoom).toBe(2.5)
    expect(toMap(after, cursor)).toEqual(toMap(before, cursor))
  })

  it('põe o herói no meio da tela', () => {
    const view = centerOn({ x: 500, y: 700 }, { width: 400, height: 800 }, 2)
    expect(toMap(view, { x: 200, y: 400 })).toEqual({ x: 500, y: 700 })
  })
})

describe('imagem do mapa', () => {
  it('cobre o mapa inteiro e fica centralizada', () => {
    const wide = coverMap({ width: 1920, height: 1080 })
    expect(wide.height).toBeCloseTo(MAP_HEIGHT)
    expect(wide.y).toBeCloseTo(0)
    expect(wide.x + wide.width / 2).toBeCloseTo(MAP_WIDTH / 2)
    expect(coverMap({ width: 3000, height: 3000 })).toEqual({ x: 0, y: 0, width: 3000, height: 3000 })
  })
})
