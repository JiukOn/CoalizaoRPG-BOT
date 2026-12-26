import { expect, it } from 'vitest'
import { readPpi, zoomForMinis } from './calibration.ts'

it('ajusta o mapa ao tamanho real da miniatura', () => {
  expect(readPpi(52.916)).toBeCloseTo(96, 0)
  expect(readPpi(0)).toBe(96)
  expect(zoomForMinis(25.4, 96, 96)).toBe(1)
  expect(zoomForMinis(25.4, 50, 96)).toBeCloseTo(1.92)
  expect(zoomForMinis(30, 50, 96)).toBeGreaterThan(1.92)
})
