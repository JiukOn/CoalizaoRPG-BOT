/* inventoryUtils.js — Encumbrance, capacity, and equipment calculations for Coalizao system */

import { calculateAttributeBonus } from './attributeRules.js'

export function calculateMaxWeight(frc = 0) {
  return 50 + 20 * Math.max(0, calculateAttributeBonus(frc))
}

/**
 * Calculates total weight of an items array
 * @param {Array} items Array of item objects with { weight, quantity }
 * @returns {number} Total weight in kg rounded to 1 decimal
 */
export function calculateTotalWeight(items = []) {
  if (!Array.isArray(items)) return 0
  const total = items.reduce((sum, item) => {
    const w = typeof item.weight === 'number' ? item.weight : 0
    const q = typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1
    return sum + (w * q)
  }, 0)
  return Math.round(total * 10) / 10
}

/**
 * Evaluates encumbrance state based on current and maximum weight
 * @param {number} currentWeight Total weight in kg
 * @param {number} maxWeight Maximum carrying capacity in kg
 * @returns {{ status: 'light'|'medium'|'overburdened', label: string, color: string, movementPenalty: number }}
 */
export function getEncumbranceStatus(currentWeight = 0, maxWeight = 50) {
  const max = maxWeight > 0 ? maxWeight : 50
  const ratio = currentWeight / max

  if (ratio <= 0.6) {
    return {
      status: 'light',
      label: 'Carga Leve',
      color: '#10B981',
      movementPenalty: 0,
    }
  } else if (ratio <= 1.0) {
    return {
      status: 'medium',
      label: 'Carga Pesada',
      color: '#F59E0B',
      movementPenalty: 0,
    }
  } else {
    return {
      status: 'overburdened',
      label: 'Sobrecarga (-2m Deslocamento)',
      color: '#EF4444',
      movementPenalty: 2,
    }
  }
}
