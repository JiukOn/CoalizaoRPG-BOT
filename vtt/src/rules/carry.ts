import { getBonus } from './attributes.ts'

interface CarriedItem {
  weight?: number
  quantity?: number
}

export function calculateMaxWeight(strength: unknown = 0): number {
  return 50 + 20 * Math.max(0, getBonus(strength))
}

export function getCarriedWeight(weight: unknown): number {
  const kilograms = Number(weight) || 0
  if (kilograms <= 0) return 0
  if (kilograms >= 20) return 20
  return kilograms >= 10 ? 10 : 5
}

export function calculateTotalWeight(items: CarriedItem[] = []): number {
  if (!Array.isArray(items)) return 0
  return items.reduce((sum, item) => sum + getCarriedWeight(item.weight) * Math.max(1, Number(item.quantity) || 1), 0)
}

export function getEncumbranceStatus(currentWeight = 0, maxWeight = 50) {
  const ratio = currentWeight / (maxWeight > 0 ? maxWeight : 50)
  if (ratio > 1) return { status: 'overburdened', label: 'Acima do limite', color: '#e4573d' }
  if (ratio > 0.6) return { status: 'medium', label: 'Perto do limite', color: '#dcb765' }
  return { status: 'light', label: 'Carga leve', color: '#9bbf74' }
}
