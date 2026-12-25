import { getCurrentHp, getMaxEnr, getMaxHp } from './attributeRules.js'

export function withVitals(entity) {
  if (!entity) return entity
  const maxEnr = getMaxEnr(entity)
  return { ...entity, maxHp: getMaxHp(entity), maxEnr, hp: getCurrentHp(entity), enr: entity.enr ?? maxEnr }
}
