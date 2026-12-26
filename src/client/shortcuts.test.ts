import { expect, it } from 'vitest'
import { DEFAULT_SHORTCUTS, fillAttributes, loadShortcuts } from './shortcuts.ts'

const hero = { attributes: { frc: 18, dex: 15, int: 12 } }

it('troca o atributo pelo bônus da ficha', () => {
  expect(fillAttributes('/r 1d20+frc [Golpe]', hero)).toBe('/r 1d20+3 [Golpe]')
  expect(fillAttributes('/r 1d20+DEX+int [Tiro]', hero)).toBe('/r 1d20+3+2 [Tiro]')
  expect(fillAttributes('/r 1d20+abc', hero)).toBe('/r 1d20+abc')
})

it('lê a ficha das criaturas, que guarda os atributos soltos', () => {
  expect(fillAttributes('/r 1d20+frc', { entityType: 'creature', frc: 30 })).toBe('/r 1d20+6')
})

it('começa com os nove atalhos', () => {
  expect(loadShortcuts()).toBe(DEFAULT_SHORTCUTS)
  expect(DEFAULT_SHORTCUTS).toHaveLength(9)
})
