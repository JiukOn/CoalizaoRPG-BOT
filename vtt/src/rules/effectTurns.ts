import { passCooldowns } from './abilityUses.ts'
import { getAttributeBonus, getCurrentHp, getMaxEnr, getMaxHp } from './attributes.ts'
import { rollDice } from './dice.ts'
import { effectName, getEffects } from './effects.ts'
import type { ActiveEffect, TurnBlock } from './effects.ts'
import type { Entity } from './entity.ts'
import { parseDamageFormula } from './equipment.ts'
import { isUnconscious } from './nearDeath.ts'

interface TurnState {
  entity: Entity
  hp: number
  enr: number
  effects: ActiveEffect[]
  block: TurnBlock | null
  messages: string[]
}

export interface TurnOutcome {
  changes: Partial<Entity>
  messages: string[]
}

type EffectRule = (state: TurnState, effect: ActiveEffect) => void

const ACTIVE_PSYCHOLOGICAL = 'psicologico_ativo'
const TURNS_UNTIL_TEST = 2
const TURNS_UNTIL_DROWNING = 3
const FAINT_TURNS = 2
const UNDEAD_TURNS = 2

const d4 = () => rollDice(1, 4)[0]!
const d20 = () => rollDice(1, 20)[0]!

const LOCKED: ActiveEffect = { id: 'locked', name: 'Travado', category: 'condicao', turnsRemaining: null }
const FAINT: ActiveEffect = { id: 'unconscious', name: 'Desmaio', category: 'condicao', turnsRemaining: FAINT_TURNS }
const UNDEAD: ActiveEffect = { id: 'undead', name: 'Morto-Vivo', category: 'condicao', turnsRemaining: null }

function addEffect(state: TurnState, effect: ActiveEffect) {
  if (state.effects.some(current => current.id === effect.id)) return
  state.effects = [...state.effects, { ...effect }]
  state.messages.push(`Recebe o efeito ${effectName(effect)}.`)
}

function hurt(state: TurnState, amount: number, cause: string, minimumHp = 0) {
  const next = Math.min(state.hp, Math.max(minimumHp, state.hp - amount))
  state.messages.push(`${cause}: ${state.hp - next} de dano, vida ${state.hp} → ${next}.`)
  state.hp = next
}

function block(state: TurnState, reason: string, action = true) {
  state.block = { action: action || Boolean(state.block?.action), movement: true, reason: state.block?.reason ?? reason }
}

const losesControl: EffectRule = (state, effect) => {
  const roll = d4()
  if (roll <= 2) state.messages.push(`${effectName(effect)}, 1d4 = ${roll}: pode perder o controle das ações. O Mestre decide.`)
}

function regenerate(state: TurnState) {
  const next = Math.max(state.hp, Math.min(getMaxHp(state.entity), state.hp + 1))
  if (next === state.hp) return
  state.messages.push(`Aura Regeneração: vida ${state.hp} → ${next}.`)
  state.hp = next
}

const RULES: Record<string, EffectRule> = {
  bleeding(state) {
    hurt(state, 1, 'Sangramento')
  },
  burning(state) {
    hurt(state, 1, 'Queimadura')
  },
  short_circuit(state) {
    const roll = d4()
    if (roll > 2) return
    block(state, 'Curto')
    state.messages.push(`Curto, 1d4 = ${roll}: fica paralisado neste turno.`)
  },
  florescence(state) {
    hurt(state, d4(), 'Florada', 1)
    if (state.hp === 1) addEffect(state, LOCKED)
  },
  steel_flu(state) {
    const roll = d20()
    if (roll <= 7) hurt(state, 1, `Gripe do Aço, 1d20 = ${roll}`)
  },
  poisoned(state, effect) {
    const formula = parseDamageFormula(effect.damage)
    if (!formula) {
      state.messages.push('Envenenado: o Mestre aplica o efeito do veneno.')
      return
    }
    const rolled = rollDice(formula.count, formula.faces).reduce((sum, value) => sum + value, 0)
    hurt(state, Math.max(0, rolled + formula.modifier), `Veneno (${effect.damage})`)
  },
  drowning(state, effect) {
    hurt(state, 1, 'Afogamento')
    if ((effect.turnsActive ?? 0) < TURNS_UNTIL_DROWNING) return
    const roll = d4()
    if (roll === 1) addEffect(state, FAINT)
  },
  undead(state) {
    if (state.hp <= 0) return
    const roll = d4()
    if (roll <= 2) hurt(state, 1, `Morto-Vivo, 1d4 = ${roll}`)
  },
  black_blood(state, effect) {
    const roll = d4()
    effect.triggered = roll <= 2
    if (effect.triggered) state.messages.push(`Sangue Negro, 1d4 = ${roll}: -1 em DEX, FRC e PRE neste turno.`)
  },
  sangralisia(state) {
    if (!state.effects.some(effect => effect.id === 'bleeding')) return
    const roll = d4()
    if (roll >= 2) return
    block(state, 'Sangralisia', false)
    state.messages.push(`Sangralisia, 1d4 = ${roll}: não consegue se mover neste turno.`)
  },
  fear(state) {
    const roll = d20()
    if (roll <= 11) return
    block(state, 'Medo')
    state.messages.push(`Medo, 1d20 = ${roll}, acima de 11: perde as ações do turno.`)
  },
  impostor(state) {
    const inferior = d4()
    if (inferior > 2) return
    const undecided = d4()
    if (undecided > 2) {
      state.messages.push('Impostor: sente-se inferior aos outros, mas consegue agir.')
      return
    }
    block(state, 'Impostor')
    state.messages.push('Impostor: fica indeciso e perde o turno.')
  },
  aura_regeneration(state) {
    regenerate(state)
    const next = Math.max(0, state.enr - 2)
    state.messages.push(`Sustentar a aura: energia ${state.enr} → ${next}.`)
    state.enr = next
  },
  under_regeneration: regenerate,
  protagonist: losesControl,
  adhd: losesControl,
  manic: losesControl,
  hyperfocus: losesControl,
}

export function rollInactivation(entity: Entity, effectId = '') {
  const roll = d20()
  const calming = getEffects(entity).reduce((sum, { calms }) => sum + (calms && (calms.effect ?? effectId) === effectId ? calms.value : 0), 0)
  const bonus = getAttributeBonus(entity, 'res') + calming
  const challenge = d20() + 5
  return { roll, bonus, total: roll + bonus, challenge, passed: roll + bonus > challenge }
}

function spendCalming(effects: ActiveEffect[], tested: ActiveEffect) {
  return effects.filter(({ calms }) => !calms?.once || (calms.effect ?? tested.id) !== tested.id)
}

function countUndeath(state: TurnState) {
  if (state.hp > 0) {
    for (const effect of state.effects) if (effect.id === 'undead') effect.turnsAtZero = 0
    return
  }
  if (state.effects.some(effect => effect.id === 'black_blood')) addEffect(state, UNDEAD)
  const undead = state.effects.find(effect => effect.id === 'undead')
  if (!undead) return
  undead.turnsAtZero = (undead.turnsAtZero ?? 0) + 1
  if (undead.turnsAtZero <= UNDEAD_TURNS) {
    state.messages.push(`Morto-Vivo: segue de pé sem vida, turno ${undead.turnsAtZero} de ${UNDEAD_TURNS}.`)
    return
  }
  state.effects = state.effects.filter(effect => effect.id !== 'undead' && effect.id !== 'black_blood')
  state.messages.push('Morto-Vivo: a força acabou.')
}

function tryToInactivate(state: TurnState) {
  for (const effect of state.effects) {
    if (effect.category !== ACTIVE_PSYCHOLOGICAL || (effect.turnsActive ?? 0) < TURNS_UNTIL_TEST) continue
    const { total, challenge, passed } = rollInactivation({ ...state.entity, effects: state.effects }, effect.id)
    state.messages.push(`${effectName(effect)}, teste de RES: ${total} contra ${challenge}. ${passed ? 'O efeito passou.' : 'O efeito continua.'}`)
    state.effects = spendCalming(state.effects, effect).filter(current => !passed || current !== effect)
  }
}

export function startTurn(entity: Entity): TurnOutcome {
  const current = getEffects(entity)
  if (current.length === 0) return { changes: {}, messages: [] }
  const enr = Number(entity.enr ?? getMaxEnr(entity)) || 0
  const state: TurnState = {
    entity,
    hp: getCurrentHp(entity),
    enr,
    effects: current.map(effect => ({ ...effect, triggered: false, turnsActive: (effect.turnsActive ?? 0) + 1 })),
    block: null,
    messages: [],
  }
  countUndeath(state)
  if (!isUnconscious({ ...entity, hp: state.hp, effects: state.effects })) {
    tryToInactivate(state)
    for (const effect of state.effects) RULES[effect.id ?? '']?.(state, effect)
  }
  return {
    changes: {
      effects: state.effects,
      turnBlock: state.block,
      ...(state.hp === getCurrentHp(entity) ? {} : { hp: state.hp }),
      ...(state.enr === enr ? {} : { enr: state.enr }),
    },
    messages: state.messages,
  }
}

export function endTurn(entity: Entity): TurnOutcome {
  const messages: string[] = []
  const abilityUses = passCooldowns(entity)
  const effects = getEffects(entity).flatMap(effect => {
    if (effect.turnsRemaining == null) return [effect]
    const turnsRemaining = effect.turnsRemaining - 1
    if (turnsRemaining > 0) return [{ ...effect, turnsRemaining }]
    messages.push(`${effectName(effect)} acabou.`)
    return []
  })
  return {
    changes: {
      ...(getEffects(entity).length > 0 ? { effects } : {}),
      ...(abilityUses ? { abilityUses } : {}),
      ...(entity.turnBlock ? { turnBlock: null } : {}),
    },
    messages,
  }
}

export function calmMind(entity: Entity, restResult: 'good' | 'critical'): TurnOutcome {
  const effects = getEffects(entity)
  const target = effects.find(effect => effect.category === ACTIVE_PSYCHOLOGICAL)
  if (!target) return { changes: {}, messages: [] }
  if (restResult === 'good') {
    const { total, challenge, passed } = rollInactivation(entity, target.id)
    const spent = spendCalming(effects, target)
    if (!passed) return { changes: spent.length === effects.length ? {} : { effects: spent }, messages: [`${effectName(target)} continua: ${total} contra ${challenge}.`] }
  }
  return {
    changes: { effects: effects.filter(effect => effect !== target) },
    messages: [`${effectName(target)} passou com o descanso.`],
  }
}
