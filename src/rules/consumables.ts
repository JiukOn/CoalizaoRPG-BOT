import { getCurrentHp, getMaxHp } from './attributes.ts'
import { rollDie } from './dice.ts'
import { effectName, getEffects } from './effects.ts'
import type { Entity } from './entity.ts'
import type { BagItem, Item } from './equipment.ts'
import { ITEM_EFFECTS, isUsable, type ItemEffect } from './itemEffects.ts'
import { clearNearDeathOnHeal } from './nearDeath.ts'
import { getI18nText, simplify } from './text.ts'

type Changes = Partial<Entity>
type Result = { refusal: string } | { changes: Changes, message: string }

const HEALING_TEST = ['cha_de_bati', 'ervas_psicodelicas']
const HEALING_DIFFICULTY = 10

const amountOf = ({ quantity }: BagItem) => quantity ?? 1

export function findCatalogItem(item: Item | null | undefined, catalog: Item[]): Item | null {
  return catalog.find(({ id }) => id === item?.id)
    ?? catalog.find(({ name }) => simplify(getI18nText(name)) === simplify(getI18nText(item?.name)))
    ?? null
}

export function getConsumables(inventory: unknown): BagItem[] {
  const bag: BagItem[] = Array.isArray(inventory) ? inventory : []
  return bag.filter(item => (item.type === 'consumable' || isUsable(item.id)) && amountOf(item) > 0)
}

function spend(bag: BagItem[], itemId: string): BagItem[] {
  return bag
    .map(item => (item.id === itemId ? { ...item, quantity: amountOf(item) - 1 } : item))
    .filter(item => item.id !== itemId || item.quantity! > 0)
}

function healBy(entity: Entity, amount: number) {
  const current = getCurrentHp(entity)
  const hp = Math.max(current, Math.min(getMaxHp(entity), current + amount))
  return { changes: clearNearDeathOnHeal({ hp }), hp }
}

function applyRule(entity: Entity, { effect, ends, heal = 0 }: ItemEffect): { changes: Changes, text: string } {
  const effects = getEffects(entity)
  if (effect) return { changes: { effects: [...effects.filter(({ id }) => id !== effect.id), { ...effect }] }, text: '' }
  if (ends) {
    const target = effects.find(({ id }) => id === ends)
    if (!target) return { changes: {}, text: ' Não havia o que tratar.' }
    return { changes: { effects: effects.filter(current => current !== target) }, text: ` ${effectName(target)} acabou.` }
  }
  const { changes, hp } = healBy(entity, heal)
  return { changes, text: ` Vida: ${hp}/${getMaxHp(entity)}.` }
}

export function consumeItem(entity: Entity | null | undefined, itemId: string, catalog: Item[], { inCombat = false } = {}): Result | null {
  const item = getConsumables(entity?.inventory).find(({ id }) => id === itemId)
  if (!entity || !item) return null
  const known = findCatalogItem(item, catalog)
  const knownId = known?.id ?? ''
  const inventory = spend(entity.inventory as BagItem[], itemId)
  const description = getI18nText(known?.description)

  const rule = Object.hasOwn(ITEM_EFFECTS, knownId) ? ITEM_EFFECTS[knownId] : undefined
  if (rule) {
    if (rule.outOfCombat && inCombat) return { refusal: `${item.name} só funciona fora de combate.` }
    const { changes, text } = applyRule(entity, rule)
    return { changes: { inventory, ...changes }, message: `usou **${item.name}**. ${description}${text}` }
  }

  if (!HEALING_TEST.includes(knownId)) {
    return { changes: { inventory }, message: `usou **${item.name}**.${description ? ` ${description}` : ''} O Mestre aplica o efeito.` }
  }

  const test = rollDie(20)
  if (test <= HEALING_DIFFICULTY) {
    return { changes: { inventory }, message: `usou **${item.name}**: teste [${test}], precisava passar de ${HEALING_DIFFICULTY}. Sem efeito.` }
  }
  const heal = rollDie(4) - 1
  const { changes, hp } = healBy(entity, heal)
  return {
    changes: { inventory, ...changes },
    message: `usou **${item.name}**: teste [${test}], recuperou ${heal} de VIT (${hp}/${getMaxHp(entity)}).`,
  }
}
