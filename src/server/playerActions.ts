import { applyEntityChanges, ownsEntity, viewEntity } from '../../shared/utils/sessionRules.js'
import { withVitals } from '../../shared/utils/vitals.js'
import type { ActionReport, PlayerAction } from '../protocol/playerActions.ts'
import { canAct } from '../rules/effects.ts'
import { isUnconscious } from '../rules/nearDeath.ts'
import type { ActionOf, Context, Hero, Player, Resolution, Table } from './actionContext.ts'
import {
  rollAttack, rollAttribute, rollDispute, rollFreely, rollHiding, rollInvestigation, rollMove, rollRest, rollTravel, useItem,
} from './playerRolls.ts'
import {
  addItem, buy, changeVitals, chooseProjectile, dropItem, equip, leaveStealth, levelUp, modifyWeapon, sayCatchphrase, sell, setQuantity, spendPoint, unequip, useSkill,
} from './playerSheet.ts'
import type { GameState, PlayerSync } from './playerSync.ts'

interface Announcer {
  gameState: GameState | null
  sync: Pick<PlayerSync, 'sendEntityChanges'>
  toHost: (payload: object) => void
}

interface Channel extends Table, Announcer {
  toPlayers: (build: (player: Player) => object) => void
  toPlayer: (payload: object) => void
}

const WITHOUT_HERO: PlayerAction['kind'][] = ['roll', 'opposed']
const NEEDS_ACTION: PlayerAction['kind'][] = ['investigate', 'stealth', 'attack', 'move', 'travel', 'item', 'vitals', 'skill', 'catchphrase']

function resolveWithHero(context: Context, action: PlayerAction): Resolution {
  switch (action.kind) {
    case 'attribute': return rollAttribute(context, action)
    case 'investigate': return rollInvestigation(context, action)
    case 'stealth': return rollHiding(context, action)
    case 'attack': return rollAttack(context, action)
    case 'move': return rollMove(context)
    case 'travel': return rollTravel(context)
    case 'rest': return rollRest(context)
    case 'item': return useItem(context, action)
    case 'opposed': return rollDispute(action)
    case 'roll': return rollFreely(context, action)
    case 'vitals': return changeVitals(context, action)
    case 'point': return spendPoint(context, action)
    case 'catchphrase': return sayCatchphrase(context, action)
    case 'reveal': return leaveStealth(context)
    case 'skill': return useSkill(context, action)
    case 'levelUp': return levelUp(context, action)
    case 'projectile': return chooseProjectile(context, action)
    case 'equip': return equip(context, action)
    case 'unequip': return unequip(context, action)
    case 'addItem': return addItem(context, action)
    case 'setQuantity': return setQuantity(context, action)
    case 'dropItem': return dropItem(context, action)
    case 'buy': return buy(context, action)
    case 'sell': return sell(context, action)
    case 'modifyWeapon': return modifyWeapon(context, action)
  }
}

export function resolvePlayerAction(table: Table, { playerName, characterId }: Player, action: PlayerAction): Resolution {
  const own = findHero(table.gameState, characterId)
  if (!own) {
    if (!WITHOUT_HERO.includes(action.kind)) return { refusal: 'Seu herói ainda não está na mesa.' }
    return action.kind === 'opposed' ? rollDispute(action) : rollFreely({ playerName }, action as ActionOf<'roll'>)
  }
  const hero = withVitals(viewEntity(own, characterId)) as Hero
  if (NEEDS_ACTION.includes(action.kind) && (isUnconscious(hero) || !canAct(hero))) {
    return { refusal: 'Seu herói não pode agir agora.' }
  }
  return resolveWithHero({ ...table, hero, playerName, characterId }, action)
}

function findHero(gameState: GameState | null, characterId: Player['characterId']) {
  return Object.values(gameState?.entityMap ?? {}).find(entity => ownsEntity(characterId, entity))
}

function saveChanges({ gameState, sync, toHost }: Announcer, { playerName, playerId, characterId }: Player, changes: Partial<Hero>) {
  const own = findHero(gameState, characterId)!
  const updated = applyEntityChanges(gameState, own.tableId ?? own.id, changes)!
  toHost({ type: 'token_move', data: { id: updated.entity.tableId ?? updated.entity.id, changes }, from: playerName, playerId })
  sync.sendEntityChanges(updated, changes as Record<string, unknown>)
}

export function awardXp(announcer: Announcer, players: Iterable<Player>, amount: number) {
  for (const player of players) {
    const hero = findHero(announcer.gameState, player.characterId)
    if (hero) saveChanges(announcer, player, { xp: (Number(hero.xp) || 0) + amount })
  }
}

export function runPlayerAction(channel: Channel, player: Player, action: PlayerAction) {
  const { toHost, toPlayers, toPlayer } = channel
  const outcome = resolvePlayerAction(channel, player, action)
  if ('refusal' in outcome) {
    toPlayer({ type: 'error', code: 'action_refused', message: outcome.refusal })
    return
  }

  const { playerName, playerId } = player
  const signature = { from: playerName, playerId }
  const { lines, changes = {}, rest, secret, masterOnly, event } = outcome

  if (Object.keys(changes).length > 0) saveChanges(channel, player, changes)

  toPlayer({ type: 'action_result', data: { lines, ...(rest ? { rest } : {}) } satisfies ActionReport })

  const say = (text: string) => ({ type: 'chat_message', sender: playerName, text, isWhisper: false, timestamp: new Date().toISOString() })
  if (secret) {
    toHost({ ...say(secret), isWhisper: true, target: 'Mestre' })
    return
  }

  const notices = [
    ...lines.flatMap(({ text, roll }) => [
      ...(roll ? [{ type: 'dice_roll', data: { playerName, diceType: roll.diceType, result: roll.result, raw: roll.raw }, ...signature }] : []),
      say(text),
    ]),
    ...(event ? [{ type: 'combat_event', data: event, ...signature }] : []),
  ]
  for (const notice of notices) {
    toHost(notice)
    if (!masterOnly) toPlayers(() => notice)
  }
}
