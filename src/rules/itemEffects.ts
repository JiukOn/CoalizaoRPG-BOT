import type { ActiveEffect } from './effects.ts'

export interface ItemEffect {
  effect?: ActiveEffect
  ends?: string
  heal?: number
  outOfCombat?: boolean
}

export const ITEM_EFFECTS: Record<string, ItemEffect> = {
  shadow_potion: { effect: { id: 'shadow_potion', name: 'Poção Sombra', category: 'item', turnsRemaining: 3, tests: [{ action: 'stealth', value: 2 }] } },
  strength_potion: { effect: { id: 'strength_potion', name: 'Poção de Força', category: 'item', turnsRemaining: 3, attributes: { frc: 2 } } },
  double_potion: { effect: { id: 'double_potion', name: 'Poção do Dobro', category: 'item', turnsRemaining: 2 } },
  wine_bottle: { effect: { id: 'wine_bottle', name: 'Vinho', category: 'item', turnsRemaining: 3, attributes: { crm: 1, pre: -1 } } },
  brizadeiros: { effect: { id: 'brizadeiros', name: 'Brizadeiros', category: 'item', turnsRemaining: 2, attributes: { pre: -1 }, calms: { value: 2 } } },
  cigarettes: { effect: { id: 'cigarettes', name: 'Cigarro', category: 'item', turnsRemaining: null, calms: { value: 2, effect: 'anxiety', once: true } } },
  nasal_serum: { ends: 'nausea' },
  bandages: { ends: 'bleeding' },
  bati_fruit: { heal: 1, outOfCombat: true },
}

const LEFT_TO_MASTER = ['oracle_scroll']

export function isUsable(id: string | undefined): boolean {
  return id !== undefined && (Object.hasOwn(ITEM_EFFECTS, id) || LEFT_TO_MASTER.includes(id))
}
