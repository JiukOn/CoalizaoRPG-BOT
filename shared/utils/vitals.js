export function withVitals(entity) {
  if (!entity) return entity
  const attrs = entity.attributes || {}
  const maxHp = entity.maxHp ?? entity.vitMax ?? (attrs.vit ? attrs.vit * 2 : 20)
  const maxEnr = entity.maxEnr ?? (attrs.enr ? attrs.enr * 2 : 20)
  return { ...entity, maxHp, maxEnr, hp: entity.hp ?? maxHp, enr: entity.enr ?? maxEnr }
}
