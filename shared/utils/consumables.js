import { rollDice } from '../../src/rules/dice.ts'
import { getCurrentHp, getMaxHp } from '../../src/rules/attributes.ts'
import { effectName, getEffects } from '../../src/rules/effects.ts'
import { ITEM_EFFECTS, isUsable } from '../../src/rules/itemEffects.ts'
import { clearNearDeathOnHeal } from '../../src/rules/nearDeath.ts'

const HEALING_TEST = new Set(['cha_de_bati', 'ervas_psicodelicas'])

function normalize(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

export function findCatalogItem(item, catalog) {
  return catalog.find(entry => entry.id === item?.id)
    || catalog.find(entry => normalize(entry.name?.['pt-br']) === normalize(item?.name))
    || null
}

export function getConsumables(inventory) {
  return (Array.isArray(inventory) ? inventory : []).filter(item => (item.type === 'consumable' || isUsable(item.id)) && (item.quantity ?? 1) > 0)
}

function spend(inventory, itemId) {
  return inventory
    .map(item => (item.id === itemId ? { ...item, quantity: (item.quantity ?? 1) - 1 } : item))
    .filter(item => item.id !== itemId || item.quantity > 0)
}

function healBy(entity, amount) {
  const hp = Math.max(getCurrentHp(entity), Math.min(getMaxHp(entity), getCurrentHp(entity) + amount))
  return { changes: clearNearDeathOnHeal({ hp }), hp }
}

function applyRule(entity, { effect, ends, heal }) {
  if (effect) {
    const others = getEffects(entity).filter(current => current.id !== effect.id)
    return { changes: { effects: [...others, { ...effect }] }, text: '' }
  }
  if (ends) {
    const target = getEffects(entity).find(current => current.id === ends)
    if (!target) return { changes: {}, text: ' Não havia o que tratar.' }
    return { changes: { effects: getEffects(entity).filter(current => current !== target) }, text: ` ${effectName(target)} acabou.` }
  }
  const { changes, hp } = healBy(entity, heal)
  return { changes, text: ` Vida: ${hp}/${getMaxHp(entity)}.` }
}

export function consumeItem(entity, itemId, catalog, { inCombat = false } = {}) {
  const item = getConsumables(entity?.inventory).find(entry => entry.id === itemId)
  if (!item) return null
  const known = findCatalogItem(item, catalog)
  const changes = { inventory: spend(entity.inventory, itemId) }

  const description = known?.description?.['pt-br']
  const rule = Object.hasOwn(ITEM_EFFECTS, known?.id ?? '') ? ITEM_EFFECTS[known.id] : null
  if (rule?.outOfCombat && inCombat) return { refusal: `${item.name} só funciona fora de combate.` }
  if (rule) {
    const { changes: ruled, text } = applyRule(entity, rule)
    return { changes: { ...changes, ...ruled }, message: `usou **${item.name}**. ${description}${text}` }
  }

  if (!HEALING_TEST.has(known?.id)) {
    return { changes, message: `usou **${item.name}**.${description ? ` ${description}` : ''} O Mestre aplica o efeito.` }
  }

  const test = rollDice(1, 20)[0]
  if (test <= 10) {
    return { changes, message: `usou **${item.name}**: teste [${test}], precisava passar de 10. Sem efeito.` }
  }
  const heal = rollDice(1, 4)[0] - 1
  const healed = healBy(entity, heal)
  return {
    changes: { ...changes, ...healed.changes },
    message: `usou **${item.name}**: teste [${test}], recuperou ${heal} de VIT (${healed.hp}/${getMaxHp(entity)}).`,
  }
}
