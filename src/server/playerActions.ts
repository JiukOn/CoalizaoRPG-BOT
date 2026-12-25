import { consumeItem } from '../../shared/utils/consumables.js'
import {
  applyEntityChanges, findEntityKey, getEntityName, ownsEntity, viewEntity, visibleKeysFor,
} from '../../shared/utils/sessionRules.js'
import { withVitals } from '../../shared/utils/vitals.js'
import type { ActionLine, ActionReport, PlayerAction, RestReport } from '../protocol/playerActions.ts'
import { ATTRIBUTES, getAttributeBonus } from '../rules/attributes.ts'
import type { Attribute } from '../rules/attributes.ts'
import { distanceMeters } from '../rules/auras.ts'
import { getWeaponModifications } from '../rules/combat.ts'
import { classifyD20, classifyD4, rollDice } from '../rules/dice.ts'
import { wearAttackerWeapon } from '../rules/durability.ts'
import { calmMind } from '../rules/effectTurns.ts'
import { canAct, canMove, getBlock, rollMovementDie, rollTest } from '../rules/effects.ts'
import type { TestAction } from '../rules/effects.ts'
import type { Entity } from '../rules/entity.ts'
import { findEquippedWeapon } from '../rules/equipment.ts'
import { investigate } from '../rules/investigation.ts'
import type { MapState } from '../rules/mapPatch.ts'
import { longMovement, shortMovement } from '../rules/movement.ts'
import { isUnconscious } from '../rules/nearDeath.ts'
import { rollOpposed } from '../rules/opposed.ts'
import { findLauncher, getLoaded, listProjectiles, spendProjectile } from '../rules/projectiles.ts'
import { applyRest } from '../rules/rest.ts'
import { rollStealth } from '../rules/stealth.ts'
import { getModificationBonuses } from '../rules/weaponModifications.ts'
import type { Catalog } from './catalog.ts'
import type { GameState, PlayerSync } from './playerSync.ts'

type Hero = Entity & { hp: number; maxHp: number; enr: number; maxEnr: number; mapX?: number; mapY?: number }
type ActionOf<K extends PlayerAction['kind']> = Extract<PlayerAction, { kind: K }>
type TestAsk = Pick<ActionOf<'attribute'>, 'mode' | 'tendency'>

interface Player {
  playerName: string
  playerId?: string
  characterId?: string | number | null
}

interface Table {
  gameState: GameState | null
  mapState: MapState | null
  catalog: Catalog
}

interface Context extends Table {
  hero: Hero
  playerName: string
  characterId: Player['characterId']
}

interface Outcome {
  lines: ActionLine[]
  changes?: Partial<Hero>
  rest?: RestReport
  secret?: string
  event?: { summary: string; attacker: string; defender: string }
}

type Resolution = Outcome | { refusal: string }

interface Channel extends Table {
  sync: PlayerSync
  toHost: (payload: object) => void
  toPlayers: (build: (player: Player) => object) => void
  toPlayer: (payload: object) => void
}

const WITHOUT_HERO = ['roll', 'opposed']
const WHILE_BLOCKED = ['roll', 'opposed', 'attribute', 'rest']
const MODE_TAGS: Record<string, string> = { advantage: ' (Vantagem)', disadvantage: ' (Desvantagem)', normal: '' }

const signed = (value: number) => (value >= 0 ? `+${value}` : `${value}`)
const bold = (name: string) => `**${name}**`

function readTest({ hero, catalog }: Context, { mode, tendency }: TestAsk) {
  const owned = tendency != null && catalog.tendencies.list(hero.tendencies).includes(tendency)
  return {
    options: { advantage: mode === 'advantage' || owned, disadvantage: mode === 'disadvantage' },
    tag: owned ? `, tendência ${catalog.tendencies.nameOf(tendency)}` : '',
  }
}

function sufferTest({ hero, playerName }: Context, { notes, selfDamage }: { notes: string[]; selfDamage: number }) {
  return {
    lines: notes.map(note => ({ text: `${bold(playerName)}: ${note}.` })),
    changes: selfDamage > 0 ? { hp: Math.max(0, hero.hp - selfDamage) } : {},
  }
}

function testAttribute(context: Context, ask: TestAsk, attribute: Attribute, action: TestAction, extraBonus = 0) {
  const { options, tag } = readTest(context, ask)
  const test = rollTest(context.hero, { attribute, action, ...options })
  const bonus = getAttributeBonus(context.hero, attribute) + extraBonus + test.modifier
  const classification = classifyD20(test.roll)
  const total = test.roll + bonus
  return {
    ...test,
    bonus,
    total,
    classification,
    tag: `${MODE_TAGS[test.mode]}${tag}`,
    math: (reason = '') => `[${test.results.join(', ')}] → [${test.roll}] ${signed(bonus)}${reason} = ${bold(String(total))}, *${classification.label}*`,
    aftermath: sufferTest(context, test),
  }
}

function rollFree({ playerName }: Pick<Context, 'playerName'>, action: ActionOf<'roll'>): Outcome {
  const { sides, modifier, label, mode, secret } = action
  const picks = mode !== 'normal' && sides === 20 && action.count === 1
  const raw = rollDice(picks ? 2 : action.count, sides)
  const kept = picks ? (mode === 'advantage' ? Math.max(...raw) : Math.min(...raw)) : raw.reduce((sum, die) => sum + die, 0)
  const result = kept + modifier
  const classification = action.count === 1 ? (sides === 20 ? classifyD20 : classifyD4)(kept) : undefined
  const formula = `${action.count}d${sides}${modifier === 0 ? '' : signed(modifier)}${picks ? MODE_TAGS[mode] : ''}`
  const text = `${bold(playerName)} rolou ${formula}${label ? `, ${label}` : ''}: [${raw.join(', ')}] = ${bold(String(result))}${classification ? `, *${classification.label}*` : ''}`
  if (secret) {
    return { lines: [{ text: `Rolagem secreta${label ? `, ${label},` : ''} enviada ao Mestre.` }], secret: `Rolagem secreta. ${text}` }
  }
  return {
    lines: [{
      text,
      roll: { rollerName: playerName, diceType: formula, result, raw, modifier, ...(classification ? { classification } : {}), ...(label ? { note: label } : {}) },
    }],
  }
}

function rollAttribute(context: Context, action: ActionOf<'attribute'>): Outcome {
  const name = ATTRIBUTES.find(({ key }) => key === action.attribute)!.name
  const test = testAttribute(context, action, action.attribute, 'test')
  return {
    lines: [
      {
        text: `Teste de ${bold(name)} (${action.attribute.toUpperCase()})${test.tag}: ${test.math()}`,
        roll: {
          rollerName: context.playerName,
          diceType: `1d20${signed(test.bonus)} (${name})${MODE_TAGS[test.mode]}`,
          result: test.total,
          raw: test.results,
          modifier: test.bonus,
          classification: test.classification,
        },
      },
      ...test.aftermath.lines,
    ],
    changes: test.aftermath.changes,
  }
}

function rollInvestigation(context: Context, action: ActionOf<'investigate'>): Outcome {
  const { options, tag } = readTest(context, action)
  const result = investigate(context.hero, action.id, action.attribute, options)
  const { lines, changes } = sufferTest(context, result)
  return { lines: [{ text: `${bold(context.playerName)}${tag}. ${result.message}` }, ...lines], changes }
}

function rollHiding(context: Context, action: ActionOf<'stealth'>): Outcome {
  const { options, tag } = readTest(context, action)
  const result = rollStealth(context.hero, action.id, options)
  const { lines, changes } = sufferTest(context, result)
  return {
    lines: [{ text: `${bold(context.playerName)}${tag}. ${result.message}` }, ...lines],
    changes: { ...changes, stealth: result.stealth },
  }
}

function findTarget({ gameState, mapState, characterId }: Context, targetId: ActionOf<'attack'>['targetId']) {
  const key = findEntityKey(gameState, targetId)
  if (key == null || !visibleKeysFor(gameState, mapState, characterId).has(key)) return null
  return gameState!.entityMap![key] as unknown as Hero
}

function rollAttack(context: Context, action: ActionOf<'attack'>): Resolution {
  const { hero, playerName, mapState, catalog: { itemsById } } = context
  const target = findTarget(context, action.targetId)
  const isMelee = action.attackType === 'melee'
  const launcher = isMelee ? null : findLauncher(hero, itemsById)
  const loaded = isMelee ? null : getLoaded(hero) ?? (launcher ? listProjectiles(hero, itemsById)[0] ?? null : null)
  const gridSize = Number((mapState?.gridConfig as { size?: number } | null | undefined)?.size) || 0
  const distance = target && gridSize > 0 ? distanceMeters(hero, target, gridSize) : null

  if (launcher && !loaded) return { refusal: `${launcher.item.name} precisa de um projétil, e a mochila não tem nenhum.` }
  if (launcher?.range && distance !== null && distance > launcher.range) {
    return { refusal: `${launcher.item.name} alcança ${launcher.range} m, e o alvo está mais longe.` }
  }

  const weapon = loaded
    ? { name: launcher ? `${launcher.item.name}, ${loaded.name}` : loaded.name, damage: loaded.damage }
    : findEquippedWeapon(hero.equipment, itemsById)?.weapon
  const weaponName = weapon?.name || (isMelee ? 'Corpo a corpo' : 'À distância')
  const attribute = isMelee ? 'frc' : 'pre'
  const test = testAttribute(context, action, attribute, 'attack', getModificationBonuses(getWeaponModifications(hero), attribute).attack)
  const targetName = target ? getEntityName(target) as string : ''
  const against = target ? ` contra ${bold(targetName)}${distance === null ? '' : ` (${distance.toFixed(1).replace('.', ',')} m)`}` : ''

  const lines: ActionLine[] = [
    {
      text: `${bold(`Ataque, ${weaponName}`)}${test.tag}${against}: ${test.math(isMelee ? ' (Força)' : ' (Precisão)')}`,
      roll: {
        rollerName: playerName,
        diceType: `1d20${signed(test.bonus)} (${weaponName})${MODE_TAGS[test.mode]}`,
        result: test.total,
        raw: test.results,
        modifier: test.bonus,
        classification: test.classification,
        note: weapon?.damage ? `Arma: ${weaponName}. Dano: ${weapon.damage}` : `Ataque de ${attribute.toUpperCase()} contra a Defesa do alvo`,
        ...(target ? { targetName, targetId: target.tableId ?? target.id! } : {}),
      },
    },
    ...test.aftermath.lines,
  ]

  let changes: Partial<Hero> = { ...test.aftermath.changes }
  const shooter = { ...hero, projectile: loaded }
  const shot = isMelee ? null : spendProjectile(shooter)
  if (shot) {
    changes = { ...changes, ...shot.changes, projectile: loaded }
    lines.push({ text: `${bold(playerName)} ${shot.message}` })
  }
  const attacker = { ...(isMelee ? hero : shooter), ...changes }
  const worn = wearAttackerWeapon(attacker, { attackType: action.attackType, attackRoll: test.roll, hit: false }, itemsById)
  if (worn) {
    changes = { ...changes, ...worn.changes }
    lines.push({ text: `${bold(playerName)}: ${worn.message}` })
  }

  return {
    lines,
    changes,
    ...(target ? { event: { summary: `${playerName} atacou ${targetName} (${test.total})`, attacker: playerName, defender: targetName } } : {}),
  }
}

function rollMove({ hero, playerName }: Context): Resolution {
  if (!canMove(hero)) return { refusal: `${getBlock(hero)?.reason}: você não consegue se mover neste turno.` }
  const dex = getAttributeBonus(hero, 'dex')
  const { roll, results, notes } = rollMovementDie(hero)
  const classification = classifyD4(roll)
  const meters = shortMovement(roll, dex)
  return {
    lines: [
      ...notes.map(note => ({ text: `${bold(playerName)}: ${note}.` })),
      {
        text: `**Movimento curto**: 1d4 = ${roll}, *${classification.label}*, com DEX ${signed(dex)}: ${bold(`${meters} metros`)}`,
        roll: {
          rollerName: playerName,
          diceType: '1d4 (Movimento)',
          result: meters,
          raw: results,
          modifier: 0,
          classification,
          note: `1d4 (${roll}) com DEX ${signed(dex)}: ${meters} metros`,
        },
      },
    ],
  }
}

function rollTravel({ hero, playerName }: Context): Outcome {
  const { roll, notes } = rollMovementDie(hero)
  const kilometers = longMovement(roll, getAttributeBonus(hero, 'dex'))
  return { lines: [{ text: `${bold(playerName)}, viagem do dia: 1d4 = ${roll}, até **${kilometers} km**.${notes.map(note => ` ${note}.`).join('')}` }] }
}

function rollRest({ hero, playerName }: Context): Outcome {
  const [d20] = rollDice(1, 20) as [number]
  const { rule, changes } = applyRest({ ...hero, attributeLosses: hero.attributeLosses ?? {} }, d20)
  const mind = rule.id === 'good' || rule.id === 'critical' ? calmMind(hero, rule.id) : { changes: {}, messages: [] }
  return {
    lines: [{ text: [`${bold(playerName)} descansou: 1d20 = **${d20}** (${rule.label}). ${rule.summary}`, ...mind.messages].join(' ') }],
    changes: { ...changes, ...mind.changes },
    rest: { d20, label: rule.label, summary: rule.summary, duration: rule.duration, mind: mind.messages, hp: changes.hp, enr: changes.enr },
  }
}

function useItem({ hero, playerName, catalog }: Context, { itemId }: ActionOf<'item'>): Resolution {
  const result = consumeItem(hero, itemId, catalog.items)
  if (!result) return { refusal: 'Esse item não está mais na sua mochila.' }
  return { lines: [{ text: `${bold(playerName)} ${result.message}` }], changes: result.changes as Partial<Hero> }
}

function rollDispute({ attackerName, attackerBonus, defenderName, defenderBonus }: ActionOf<'opposed'>): Outcome {
  const { attacker, defender, message } = rollOpposed({ name: attackerName, bonus: attackerBonus }, { name: defenderName, bonus: defenderBonus })
  const show = ({ name, die, bonus, total }: typeof attacker) => `${name}: **${total}** ([${die}] ${signed(bonus)})`
  return { lines: [{ text: `${message} ${show(attacker)} contra ${show(defender)}.` }] }
}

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
    case 'roll': return rollFree(context, action)
  }
}

export function resolvePlayerAction(table: Table, { playerName, characterId }: Player, action: PlayerAction): Resolution {
  const own = Object.values(table.gameState?.entityMap ?? {}).find(entity => ownsEntity(characterId, entity))
  if (!own) {
    if (!WITHOUT_HERO.includes(action.kind)) return { refusal: 'Seu herói ainda não está na mesa.' }
    return action.kind === 'opposed' ? rollDispute(action) : rollFree({ playerName }, action as ActionOf<'roll'>)
  }
  const hero = withVitals(viewEntity(own, characterId)) as Hero
  if (!WHILE_BLOCKED.includes(action.kind) && (isUnconscious(hero) || !canAct(hero))) {
    return { refusal: 'Seu herói não pode agir agora.' }
  }
  return resolveWithHero({ ...table, hero, playerName, characterId }, action)
}

export function runPlayerAction(channel: Channel, player: Player, action: PlayerAction) {
  const { gameState, sync, toHost, toPlayers, toPlayer } = channel
  const outcome = resolvePlayerAction(channel, player, action)
  if ('refusal' in outcome) {
    toPlayer({ type: 'error', code: 'action_refused', message: outcome.refusal })
    return
  }

  const { playerName, playerId, characterId } = player
  const signature = { from: playerName, playerId }
  const { lines, changes = {}, rest, secret, event } = outcome

  if (Object.keys(changes).length > 0) {
    const own = Object.values(gameState!.entityMap!).find(entity => ownsEntity(characterId, entity))!
    const updated = applyEntityChanges(gameState, own.tableId ?? own.id, changes)!
    toHost({ type: 'token_move', data: { id: updated.entity.tableId ?? updated.entity.id, changes }, ...signature })
    sync.sendEntityChanges(updated, changes)
  }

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
    toPlayers(() => notice)
  }
}
