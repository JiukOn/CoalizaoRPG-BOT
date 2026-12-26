import type { ActionReport, PlayerAction } from '../protocol/playerActions.ts'
import { canAct } from '../rules/effects.ts'
import { isUnconscious } from '../rules/nearDeath.ts'
import { withVitals } from '../rules/tableEntity.ts'
import { applyEntityChanges, findOwnHero, tableIdOf, type GameState } from './gameState.ts'
import type { ActionOf, Context, Hero, Outcome, Player, Resolution, Table } from './actionContext.ts'
import {
  rollAttack, rollAttribute, rollDispute, rollFreely, rollHiding, rollInvestigation, rollMove, rollRest, rollTravel, useItem,
} from './playerRolls.ts'
import {
  addItem, buy, changeVitals, chooseProjectile, dropItem, equip, leaveStealth, levelUp, modifyWeapon, sayCatchphrase, sell, setQuantity, spendPoint, unequip, useSkill,
} from './playerSheet.ts'
import type { PlayerSync } from './playerSync.ts'
import { viewEntity } from './playerView.ts'
import { describeCritical, isCritical } from './highlights.ts'
import type { Room } from './room.ts'

interface Announcer {
  gameState: GameState | null
  sync: Pick<PlayerSync, 'sendEntityChanges'>
  toHost: (payload: object) => void
}

interface Channel<Actor extends Player> extends Table, Announcer {
  toPlayers: (payload: object, except: Actor) => void
  send: (player: Actor, payload: object) => void
  tellRoll: (who: string, text: string) => void
  tellHighlight: Room['tellHighlight']
}

const WITHOUT_HERO: PlayerAction['kind'][] = ['roll', 'opposed']
const ROLLS: PlayerAction['kind'][] = ['roll', 'attribute', 'investigate', 'stealth', 'attack', 'move', 'travel', 'rest', 'opposed']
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
  const own = findOwnHero(table.gameState, characterId)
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

function saveChanges({ gameState, sync, toHost }: Announcer, { playerName, playerId, characterId }: Player, changes: Partial<Hero>) {
  const own = findOwnHero(gameState, characterId)!
  const updated = applyEntityChanges(gameState, tableIdOf(own), changes)!
  toHost({ type: 'token_move', data: { id: tableIdOf(updated.entity), changes }, from: playerName, playerId })
  sync.sendEntityChanges(updated, changes)
}

export function awardXp(announcer: Announcer, players: Iterable<Player>, amount: number) {
  for (const player of players) {
    const hero = findOwnHero(announcer.gameState, player.characterId)
    if (hero) saveChanges(announcer, player, { xp: (Number(hero.xp) || 0) + amount })
  }
}

export function runPlayerAction<Actor extends Player>(channel: Channel<Actor>, player: Actor, action: PlayerAction): Outcome | null {
  const { toHost, toPlayers, send, tellRoll, tellHighlight } = channel
  const outcome = resolvePlayerAction(channel, player, action)
  if ('refusal' in outcome) {
    send(player, { type: 'error', code: 'action_refused', message: outcome.refusal })
    return null
  }

  const { playerName, playerId } = player
  const signature = { from: playerName, playerId }
  const { lines, changes = {}, rest, secret, masterOnly, event } = outcome

  if (Object.keys(changes).length > 0) saveChanges(channel, player, changes)

  send(player, { type: 'action_result', data: { lines, ...(rest ? { rest } : {}) } satisfies ActionReport })

  const say = (text: string) => ({ type: 'chat_message', sender: playerName, text, isWhisper: false, timestamp: new Date().toISOString() })
  if (secret) {
    toHost({ ...say(secret), isWhisper: true, target: 'Mestre' })
    return outcome
  }

  const notices = [
    ...lines.flatMap(({ text, roll }) => [
      ...(roll ? [{ type: 'dice_roll', data: { playerName, diceType: roll.diceType, result: roll.result, raw: roll.raw }, ...signature }] : []),
      say(text),
    ]),
    ...(event ? [{ type: 'combat_event', data: event, ...signature }] : []),
  ]
  if (!masterOnly && ROLLS.includes(action.kind)) tellRoll(playerName, lines.map(({ text }) => text).join('\n'))
  if (!masterOnly && isCritical(outcome)) tellHighlight(describeCritical(playerName))
  for (const notice of notices) {
    toHost(notice)
    if (!masterOnly) toPlayers(notice, player)
  }
  return outcome
}
