/* damageTypes.js — Damage types, resistances, vulnerabilities and affinities for Coalizão RPG */

export const DAMAGE_TYPES = {
  kinetic: { id: 'kinetic', label: 'Cinético / Balístico', icon: 'area', color: '#c0b0a6' },
  energy:  { id: 'energy',  label: 'Energia / Plasma',      icon: 'raio', color: '#7cc2ab' },
  fire:    { id: 'fire',    label: 'Fogo / Térmico',        icon: 'fogo', color: '#e4573d' },
  acid:    { id: 'acid',    label: 'Ácido / Químico',       icon: 'frasco', color: '#9bbf74' },
  sonic:   { id: 'sonic',   label: 'Sônico / Psíquico',     icon: 'mente', color: '#b98ba6' },
}

/**
 * Calculates final damage taking into account target's resistances, vulnerabilities and immunities
 * @param {number} rawDamage
 * @param {'kinetic'|'energy'|'fire'|'acid'|'sonic'} damageType
 * @param {object} affinities Target affinities object: { resistances: [], vulnerabilities: [], immunities: [] }
 * @returns {{ finalDamage: number, multiplier: number, affinityType: 'none'|'resistance'|'vulnerability'|'immunity', label: string }}
 */
export function calculateDamageWithAffinities(rawDamage, damageType = 'kinetic', affinities = {}) {
  if (typeof rawDamage !== 'number' || rawDamage <= 0) {
    return { finalDamage: 0, multiplier: 1, affinityType: 'none', label: 'Dano Normal' }
  }

  const immunities = Array.isArray(affinities?.immunities) ? affinities.immunities : []
  const resistances = Array.isArray(affinities?.resistances) ? affinities.resistances : []
  const vulnerabilities = Array.isArray(affinities?.vulnerabilities) ? affinities.vulnerabilities : []

  if (immunities.includes(damageType)) {
    return { finalDamage: 0, multiplier: 0, affinityType: 'immunity', label: 'Imunidade (0 Dano)' }
  }

  if (resistances.includes(damageType)) {
    const finalDamage = Math.max(1, Math.floor(rawDamage / 2))
    return { finalDamage, multiplier: 0.5, affinityType: 'resistance', label: 'Resistência (Metade do Dano)' }
  }

  if (vulnerabilities.includes(damageType)) {
    const finalDamage = rawDamage * 2
    return { finalDamage, multiplier: 2, affinityType: 'vulnerability', label: 'Vulnerabilidade (Dano Dobrado)' }
  }

  return { finalDamage: rawDamage, multiplier: 1, affinityType: 'none', label: 'Dano Normal' }
}
