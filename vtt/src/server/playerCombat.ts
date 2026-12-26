import { getCurrentHp } from '../rules/attributes.ts'
import { resolveAttack, type AttackType } from '../rules/combat.ts'
import { canAct } from '../rules/effects.ts'
import { isUnconscious } from '../rules/nearDeath.ts'
import { isOutOfProjectiles } from '../rules/projectiles.ts'
import { getI18nText } from '../rules/text.ts'
import { applyEntityChanges, findEntityKey, findOwnHero, tableIdOf, type GameState, type Id } from './gameState.ts'

interface Fighter {
  gameState: GameState | null
  playerName: string
  characterId?: Id | null
}

function findDuel({ gameState, characterId }: Fighter, targetId: Id) {
  const key = findEntityKey(gameState, targetId)
  const target = key === null ? undefined : gameState?.entityMap[key]
  const attacker = findOwnHero(gameState, characterId)
  if (key === null || !target || !attacker || isUnconscious(attacker) || !canAct(attacker)) return null
  return { key, target, attacker }
}

export function resolvePlayerAttack(fighter: Fighter, { targetId, attackType }: { targetId: Id, attackType: AttackType }) {
  const duel = findDuel(fighter, targetId)
  if (!duel || (attackType === 'ranged' && isOutOfProjectiles(duel.attacker))) return null
  const { attacker, target } = duel
  const { playerName } = fighter
  const outcome = resolveAttack({ attacker, defender: target, attackType })
  const defender = getI18nText(target.name)
  const totals = `${outcome.attackTotal} vs Defesa ${outcome.defense}`
  const summary = outcome.hit
    ? `${playerName} acertou ${defender} [${outcome.typeLabel}]: ${totals}, ${outcome.damage}`
    : `${playerName} errou ${defender} [${outcome.typeLabel}]: ${totals}`
  return { ...outcome, summary, attacker: playerName, defender, attackerId: tableIdOf(attacker), defenderId: tableIdOf(target) }
}

export function applyPlayerDamage(fighter: Fighter, { targetId, amount }: { targetId: Id, amount: number }) {
  const duel = findDuel(fighter, targetId)
  if (!duel) return null
  const changes = { hp: Math.max(0, getCurrentHp(duel.target) - amount) }
  const updated = applyEntityChanges(fighter.gameState, duel.key, changes)
  return updated && { ...updated, changes, text: `${fighter.playerName} causou ${amount} de dano a ${getI18nText(duel.target.name)}` }
}
