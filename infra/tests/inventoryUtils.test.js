import { describe, it, expect } from 'vitest'
import {
  calculateMaxWeight,
  calculateTotalWeight,
  getEncumbranceStatus
} from '@rules/carry.ts'

describe('Inventory & Encumbrance Calculations', () => {
  describe('calculateMaxWeight', () => {
    it('is 50 kg plus 20 kg per FRC bonus', () => {
      expect(calculateMaxWeight(0)).toBe(50)
      expect(calculateMaxWeight(14)).toBe(90)
      expect(calculateMaxWeight(20)).toBe(130)
      expect(calculateMaxWeight(undefined)).toBe(50)
    })
  })

  describe('calculateTotalWeight', () => {
    it('counts 5, 10 or 20 kg per item, as in Ficha.txt', () => {
      expect(calculateTotalWeight([{ weight: 1 }, { weight: 9, quantity: 2 }])).toBe(15)
      expect(calculateTotalWeight([{ weight: 10 }, { weight: 19 }])).toBe(20)
      expect(calculateTotalWeight([{ weight: 35 }, { weight: 0 }])).toBe(20)
    })

    it('returns 0 for empty array', () => {
      expect(calculateTotalWeight([])).toBe(0)
    })
  })

  describe('getEncumbranceStatus', () => {
    it('classifies light encumbrance (<= 60%)', () => {
      const status = getEncumbranceStatus(30, 100)
      expect(status.status).toBe('light')
    })

    it('classifies medium encumbrance (61% - 100%)', () => {
      const status = getEncumbranceStatus(80, 100)
      expect(status.status).toBe('medium')
    })

    it('classifies overburdened (> 100%)', () => {
      const status = getEncumbranceStatus(110, 100)
      expect(status.status).toBe('overburdened')
    })
  })
})
