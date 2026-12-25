import { getEntityKind } from './entityKind.js'
import { getAttributeBonus, getCurrentHp } from './attributeRules.js'
import { rollDice } from './diceRoller.js'

const LIMIT_WITHOUT_CARE = 2
const LIMIT_WITH_CARE = 3
const LIMIT_WITH_RESISTANCE = 4

const EMPTY_STATE = { turns: 0, cared: false, resisted: false }

export function isUnconscious(entity) {
  return getEntityKind(entity) === 'hero' && getCurrentHp(entity) <= 0
}

export function getNearDeath(entity) {
  if (!isUnconscious(entity)) return null
  const state = { ...EMPTY_STATE, ...entity.nearDeath }
  let limit = state.cared ? LIMIT_WITH_CARE : LIMIT_WITHOUT_CARE
  if (state.resisted) limit = LIMIT_WITH_RESISTANCE
  return { ...state, limit, atLimit: state.turns >= limit }
}

function toState({ turns, cared, resisted }) {
  return { turns, cared, resisted }
}

export function passNearDeathTurn(entity) {
  const current = getNearDeath(entity)
  if (!current) return null
  return toState({ ...current, turns: Math.min(LIMIT_WITH_RESISTANCE, current.turns + 1) })
}

export function setNearDeathCare(entity, cared) {
  const current = getNearDeath(entity)
  return current ? toState({ ...current, cared }) : null
}

export function rollNearDeathResistance(entity) {
  const current = getNearDeath(entity)
  if (!current) return null
  const roll = rollDice(1, 20)[0]
  const bonus = getAttributeBonus(entity, 'res')
  return {
    roll,
    bonus,
    total: roll + bonus,
    resisted: roll === 20,
    nearDeath: toState({ ...current, resisted: current.resisted || roll === 20 }),
  }
}

export function clearNearDeathOnHeal(updates) {
  return Number(updates?.hp) > 0 ? { ...updates, nearDeath: null } : updates
}
