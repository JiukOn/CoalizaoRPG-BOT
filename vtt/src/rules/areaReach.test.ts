import { expect, it } from 'vitest'
import { isInArea, type Area } from './area.ts'

const area = (shape: Area['shape'], angle = 0): Area => ({ shape, x: 0, y: 0, radiusPx: 200, angle })

it.each([
  ['circle', { x: 210, y: 0 }, true],
  ['circle', { x: 260, y: 0 }, false],
  ['cone', { x: 150, y: 100 }, true],
  ['cone', { x: -100, y: 0 }, false],
  ['line', { x: 150, y: 20 }, true],
  ['line', { x: 150, y: 80 }, false],
  ['line', { x: -80, y: 0 }, false],
] as const)('%s com alguém em %o: %s', (shape, point, isCaught) => {
  expect(isInArea(area(shape), point, 50)).toBe(isCaught)
})

it('gira com a direção e pega primeiro quem é maior', () => {
  expect(isInArea(area('cone', Math.PI), { x: -100, y: 0 }, 50)).toBe(true)
  expect(isInArea(area('circle'), { x: 235, y: 0 }, 50, 2)).toBe(true)
  expect(isInArea(area('circle'), { x: 235, y: 0 }, 50)).toBe(false)
})
