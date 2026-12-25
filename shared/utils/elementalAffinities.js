/* elementalAffinities.js — Canonical elemental relationships and damage multipliers for Coalizão RPG */

export const COALIZAO_ELEMENTS = {
  fire: {
    id: 'fire',
    name: 'Fogo',
    icon: 'fogo',
    weakAgainst: 'water',
    strongAgainst: ['wood', 'ice'],
    color: '#e4573d',
  },
  water: {
    id: 'water',
    name: 'Água',
    icon: 'agua',
    weakAgainst: 'lightning',
    strongAgainst: ['fire'],
    color: '#7cc2ab',
  },
  lightning: {
    id: 'lightning',
    name: 'Raio',
    icon: 'raio',
    weakAgainst: 'earth',
    strongAgainst: ['water'],
    color: '#dcb765',
  },
  earth: {
    id: 'earth',
    name: 'Terra',
    icon: 'terra',
    weakAgainst: 'wood',
    strongAgainst: ['lightning'],
    color: '#dcb765',
  },
  wood: {
    id: 'wood',
    name: 'Madeira',
    icon: 'madeira',
    weakAgainst: 'fire',
    strongAgainst: ['earth'],
    color: '#9bbf74',
  },
  ice: {
    id: 'ice',
    name: 'Gelo',
    icon: 'gelo',
    weakAgainst: 'fire',
    strongAgainst: ['wood'],
    color: '#7cc2ab',
  },
  void: {
    id: 'void',
    name: 'Vazio',
    icon: 'vazio',
    weakAgainst: null,
    strongAgainst: [],
    color: '#b98ba6',
  },
}

/**
 * Calculates damage multiplier based on elemental matchups
 * @param {string} attackElement Element of the incoming attack
 * @param {string} targetAffinity Innate element or protection of the target
 * @returns {{ multiplier: number, effectiveness: 'super_effective'|'not_effective'|'neutral', message: string }}
 */
export function calculateElementalDamageMultiplier(attackElement, targetAffinity) {
  if (!attackElement || !targetAffinity || attackElement === targetAffinity) {
    return { multiplier: 1.0, effectiveness: 'neutral', message: 'Dano neutro.' }
  }

  const atk = COALIZAO_ELEMENTS[attackElement]
  const def = COALIZAO_ELEMENTS[targetAffinity]

  if (!atk || !def) {
    return { multiplier: 1.0, effectiveness: 'neutral', message: 'Elemento não reconhecido.' }
  }

  // Super effective
  if (atk.strongAgainst.includes(targetAffinity) || def.weakAgainst === attackElement) {
    return {
      multiplier: 1.5,
      effectiveness: 'super_effective',
      message: `**Super Efetivo!** (${atk.name} vs ${def.name}: +50% de dano).`,
    }
  }

  // Not very effective
  if (def.strongAgainst.includes(attackElement) || atk.weakAgainst === targetAffinity) {
    return {
      multiplier: 0.5,
      effectiveness: 'not_effective',
      message: `**Pouco Efetivo!** (${atk.name} vs ${def.name}: -50% de dano).`,
    }
  }

  return { multiplier: 1.0, effectiveness: 'neutral', message: 'Dano normal.' }
}
