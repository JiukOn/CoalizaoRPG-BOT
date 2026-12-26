import { buyItemFromMerchant, sellItemToMerchant } from '../../shared/utils/merchantShop.js'
import { getMoney, refusePrice, setMoney } from '../../shared/utils/money.js'
import { getEntityName } from '../../shared/utils/sessionRules.js'
import { randomUUID } from 'node:crypto'
import type { Attribute } from '../rules/attributes.ts'
import { speak } from '../rules/catchphrase.ts'
import { EQUIPMENT_SLOTS, changeEquipment, findEquippedWeapon, findItemSlot, normalizeEquipment, resolveItem, swapEquipment } from '../rules/equipment.ts'
import type { BagItem } from '../rules/equipment.ts'
import { applyLevelUp, calculateLevelProgress, getLevelPoints } from '../rules/level.ts'
import { listProjectiles } from '../rules/projectiles.ts'
import { VISIBLE } from '../rules/stealth.ts'
import { MODIFICATION_PRICE, applyWeaponModification, removeWeaponModification } from '../rules/weaponModifications.ts'
import { bold, findTarget } from './actionContext.ts'
import type { ActionOf, Context, Hero, Outcome, Resolution } from './actionContext.ts'

const VITALS = {
  hp: { max: 'maxHp', gain: 'recuperou', loss: 'perdeu', name: 'de vida' },
  enr: { max: 'maxEnr', gain: 'recuperou', loss: 'gastou', name: 'de energia' },
} as const

const POINTS = {
  stylePoint: 'usou o **Ponto de Estilo**: um dado de Vantagem para um alvo próximo.',
  creativityPoint: 'usou o **Ponto de Criatividade**: um dado de Desvantagem para o alvo.',
}

const GONE = { refusal: 'Esse item não está mais na sua mochila.' }

const labelOf = (key: string) => EQUIPMENT_SLOTS.find(slot => slot.key === key)!.label

function tell({ playerName }: Context, message: string, changes: Partial<Hero>): Outcome {
  return { lines: [{ text: `${bold(playerName)} ${message}` }], changes }
}

function tellMaster(context: Context, message: string, changes: Partial<Hero>): Outcome {
  return { ...tell(context, message, changes), masterOnly: true }
}

function findInBag({ hero }: Context, { index, itemId }: { index: number; itemId: string }): BagItem | null {
  const item = hero.inventory[index]
  return item && String(item.id) === itemId ? item : null
}

export function changeVitals(context: Context, { field, delta }: ActionOf<'vitals'>): Resolution {
  const { hero } = context
  const { max, gain, loss, name } = VITALS[field]
  const next = Math.max(0, Math.min(hero[max], hero[field] + delta))
  const difference = next - hero[field]
  if (difference === 0) return { lines: [] }
  return tell(context, `${difference > 0 ? gain : loss} ${Math.abs(difference)} ${name} (${next}/${hero[max]}).`, { [field]: next })
}

export function spendPoint(context: Context, { point }: ActionOf<'point'>): Resolution {
  if (!context.hero[point]) return { refusal: 'Você não tem mais esse ponto.' }
  return tell(context, POINTS[point], { [point]: false })
}

export function sayCatchphrase(context: Context, { attribute }: ActionOf<'catchphrase'>): Resolution {
  const { hero, gameState } = context
  const current = gameState?.order?.[gameState.currentIndex ?? 0]
  if (!current) return { refusal: 'A frase de efeito só vale em combate.' }
  if (String(current.id) !== String(hero.tableId ?? hero.id)) return { refusal: 'A frase de efeito só pode ser dita no seu turno.' }
  const { refusal, changes, message } = speak(hero, attribute)
  return refusal === undefined ? tell(context, `falou: ${message}`, changes) : { refusal }
}

export function leaveStealth(context: Context): Resolution {
  return tell(context, 'saiu da furtividade.', { stealth: VISIBLE })
}

export function useSkill(context: Context, { skillId, targetId }: ActionOf<'skill'>): Resolution {
  const { hero, catalog: { skills } } = context
  if (!skills.getCastable(hero).some(({ id }) => id === skillId)) return { refusal: 'Essa habilidade não está na sua ficha.' }
  const target = findTarget(context, targetId)
  const { success, message, changes } = skills.cast(hero, skillId, target ? getEntityName(target) : '')
  return success ? { lines: [{ text: message }], changes } : { refusal: message }
}

export function levelUp(context: Context, { increases }: ActionOf<'levelUp'>): Resolution {
  const { hero } = context
  const level = hero.level || 1
  if (!calculateLevelProgress(hero.xp, level).canLevelUp) return { refusal: 'Ainda falta XP para subir de nível.' }
  const points = getLevelPoints(level + 1)
  const spent = Object.values(increases).reduce((sum, value) => sum + value, 0)
  if (spent !== points) return { refusal: `O nível ${level + 1} dá ${points} pontos, e você distribuiu ${spent}.` }
  const next = applyLevelUp(hero, { attributeIncreases: increases as Partial<Record<Attribute, number>> })
  const { xp, attributes, maxHp, hp, maxEnr, enr } = next
  return tell(context, `subiu para o **nível ${next.level}**, com ${maxHp} de vida máxima e ${maxEnr} de energia máxima.`, {
    level: next.level, xp, attributes, maxHp, hp, maxEnr, enr,
  })
}

export function chooseProjectile({ hero, catalog }: Context, { itemId }: ActionOf<'projectile'>): Resolution {
  if (itemId === null) return { lines: [], changes: { projectile: null } }
  const projectile = listProjectiles(hero, catalog.itemsById).find(({ id }) => id === itemId)
  return projectile ? { lines: [], changes: { projectile } } : GONE
}

export function equip(context: Context, action: ActionOf<'equip'>): Resolution {
  const { hero, catalog: { itemsById } } = context
  const item = findInBag(context, action)
  if (!item) return GONE
  const slot = findItemSlot(item, itemsById)
  if (!slot) return { refusal: `${item.name} não é um equipamento.` }
  return tellMaster(context, `equipou **${item.name}** (${labelOf(slot).toLowerCase()}).`, swapEquipment(hero, slot, item, itemsById))
}

export function unequip(context: Context, { slot }: ActionOf<'unequip'>): Resolution {
  const { hero, catalog: { itemsById } } = context
  const item = resolveItem(normalizeEquipment(hero.equipment)[slot], itemsById)
  if (!item) return { refusal: 'Não há nada equipado aí.' }
  return tellMaster(context, `guardou **${item.name}** na mochila.`, swapEquipment(hero, slot, null, itemsById))
}

export function addItem(context: Context, { name, weight, type }: ActionOf<'addItem'>): Resolution {
  const item = { id: randomUUID(), name, weight, type, quantity: 1 }
  return tellMaster(context, `colocou **${name}** na mochila.`, { inventory: [...context.hero.inventory, item] })
}

export function setQuantity(context: Context, action: ActionOf<'setQuantity'>): Resolution {
  const item = findInBag(context, action)
  if (!item) return GONE
  const { index, quantity } = action
  return tellMaster(context, `mudou **${item.name}** de ${item.quantity ?? 1} para ${quantity} na mochila.`, {
    inventory: context.hero.inventory.with(index, { ...item, quantity }),
  })
}

export function dropItem(context: Context, action: ActionOf<'dropItem'>): Resolution {
  const item = findInBag(context, action)
  if (!item) return GONE
  return tellMaster(context, `tirou **${item.name}** da mochila.`, { inventory: context.hero.inventory.toSpliced(action.index, 1) })
}

export function buy(context: Context, { itemId }: ActionOf<'buy'>): Resolution {
  const item = context.catalog.goods.get(itemId)
  if (!item) return { refusal: 'O mercador não vende esse item.' }
  const { success, message, changes } = buyItemFromMerchant(context.hero, item)
  return success ? tell(context, message, changes) : { refusal: message }
}

export function sell(context: Context, action: ActionOf<'sell'>): Resolution {
  if (!findInBag(context, action)) return GONE
  const { message, changes } = sellItemToMerchant(context.hero, action.index)
  return tell(context, message, changes)
}

export function modifyWeapon(context: Context, { modificationId }: ActionOf<'modifyWeapon'>): Resolution {
  const { hero, catalog: { itemsById, modifications } } = context
  const equipped = findEquippedWeapon(hero.equipment, itemsById)
  if (!equipped) return { refusal: 'Equipe uma arma antes de abrir a oficina.' }
  const price = modificationId === null ? 0 : MODIFICATION_PRICE
  const refusal = refusePrice(hero, 'A modificação', price)
  if (refusal) return { refusal }
  const { success, message, updatedWeapon } = modificationId === null
    ? removeWeaponModification(equipped.weapon)
    : applyWeaponModification(equipped.weapon, modifications.find(({ id }) => id === modificationId))
  if (!success) return { refusal: message }
  return {
    lines: [{ text: price > 0 ? `${message} Custou ${price} ₾.` : message }],
    changes: {
      ...changeEquipment(hero.equipment, equipped.slot, updatedWeapon!, itemsById),
      ...(price > 0 ? setMoney(getMoney(hero) - price) : {}),
    },
  }
}
