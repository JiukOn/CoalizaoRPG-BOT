import { rollDice } from '../../src/rules/dice.ts'
import { getCurrentHp, getMaxHp } from '../../src/rules/attributes.ts'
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
  return (Array.isArray(inventory) ? inventory : []).filter(item => item.type === 'consumable' && (item.quantity ?? 1) > 0)
}

function spend(inventory, itemId) {
  return inventory
    .map(item => (item.id === itemId ? { ...item, quantity: (item.quantity ?? 1) - 1 } : item))
    .filter(item => item.id !== itemId || item.quantity > 0)
}

export function consumeItem(entity, itemId, catalog) {
  const item = getConsumables(entity?.inventory).find(entry => entry.id === itemId)
  if (!item) return null
  const known = findCatalogItem(item, catalog)
  const changes = { inventory: spend(entity.inventory, itemId) }

  if (!HEALING_TEST.has(known?.id)) {
    const effect = known?.description?.['pt-br']
    return { changes, message: `usou **${item.name}**.${effect ? ` ${effect}` : ''} O Mestre aplica o efeito.` }
  }

  const test = rollDice(1, 20)[0]
  if (test <= 10) {
    return { changes, message: `usou **${item.name}**: teste [${test}], precisava passar de 10. Sem efeito.` }
  }
  const heal = rollDice(1, 4)[0] - 1
  const hp = Math.min(getMaxHp(entity), getCurrentHp(entity) + heal)
  return {
    changes: { ...changes, ...clearNearDeathOnHeal({ hp }) },
    message: `usou **${item.name}**: teste [${test}], recuperou ${heal} de VIT (${hp}/${getMaxHp(entity)}).`,
  }
}
