import type { CombateFeito, OrdemDeCombate } from '@coalizao/compartilhado/mensagens.ts'
import { ALL_EFFECTS } from '@data/effects/index.ts'
import { getAttributeBonus, getCurrentHp, getMaxHp } from '../../../rules/attributes.ts'
import { getDefense } from '../../../rules/combat.ts'
import { effectName, getEffects, type ActiveEffect } from '../../../rules/effects.ts'
import { getEntityKind } from '../../../rules/entity.ts'
import { getEntityName } from '../../../rules/text.ts'
import type { TableBeing, UpdateBeing, WriteLog } from '../table/being.ts'
import type { BattleControls } from './useBattle.ts'

export interface BattleTable {
  controls: BattleControls
  beings: TableBeing[]
  onUpdate: UpdateBeing
  onLog: WriteLog
}

export type BattleAnswer = Omit<CombateFeito, 'type' | 'pedido'>
type OrderOf<Action extends OrdemDeCombate['acao']> = Extract<OrdemDeCombate, { acao: Action }>

const ATTACK_BY_DAMAGE = { fisico: 'melee', energetico: 'magic' } as const

const simplify = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
const refuse = (texto: string): BattleAnswer => ({ texto, falhou: true })
const isHero = (being: TableBeing) => getEntityKind(being) === 'hero'
const signed = (value: number) => (value < 0 ? String(value) : `+${value}`)

function hurt({ onUpdate, onLog }: BattleTable, being: TableBeing, { valor, tipo, defesa }: OrderOf<'dano'>): BattleAnswer {
  const name = getEntityName(being.name)
  const defense = defesa ?? (tipo === 'direto' ? 0 : Math.max(0, getDefense(being, ATTACK_BY_DAMAGE[tipo])))
  const before = getCurrentHp(being)
  const after = Math.max(0, before - Math.max(0, valor - defense))
  if (after !== before) onUpdate(being.tableId, { hp: after })
  const text = `${name}: vida de ${before} para ${after} (menos ${before - after}).`
  onLog(text)
  return { texto: isHero(being) ? text : `${text} Dano rolado: ${valor}. Defesa: ${defense}.${after === 0 ? ' A vida acabou.' : ''}` }
}

function heal({ onUpdate, onLog }: BattleTable, being: TableBeing, amount: number): BattleAnswer {
  const before = getCurrentHp(being)
  const after = Math.max(before, Math.min(getMaxHp(being), before + amount))
  if (after !== before) onUpdate(being.tableId, { hp: after })
  const text = `${getEntityName(being.name)}: vida de ${before} para ${after}.`
  onLog(text)
  return { texto: text }
}

function changeEffect({ onUpdate, onLog }: BattleTable, being: TableBeing, { efeito, turnos, remover }: OrderOf<'efeito'>): BattleAnswer {
  const name = getEntityName(being.name)
  const active = getEffects(being)
  const isSame = (effect: ActiveEffect) => simplify(effectName(effect)) === simplify(efeito)
  const current = active.find(isSame)
  if (remover) {
    if (!current) return refuse(`${name} não está com ${efeito}.`)
    onUpdate(being.tableId, { effects: active.filter(effect => effect !== current) })
    const text = `${name} se livrou de ${effectName(current)}.`
    onLog(text)
    return { texto: text }
  }
  const known = (ALL_EFFECTS as ActiveEffect[]).find(isSame) ?? { id: `mesa-${simplify(efeito)}`, name: efeito, category: 'condicao' }
  onUpdate(being.tableId, { effects: [...active.filter(effect => effect !== current), { ...known, turnsRemaining: turnos, turnsActive: 0 }] })
  const text = `${name} recebeu ${effectName(known)}${turnos === null ? '' : `, por ${turnos} ${turnos === 1 ? 'turno' : 'turnos'}`}.`
  onLog(text)
  return { texto: text }
}

function describe({ controls: { battle }, beings }: BattleTable): BattleAnswer {
  const lines = battle.order.map(({ id, initiativeTotal }, index) => {
    const being = beings.find(({ tableId }) => tableId === id)
    if (!being) return ''
    const effects = getEffects(being).map(effect => effectName(effect) + (effect.turnsRemaining == null ? '' : ` (${effect.turnsRemaining})`))
    return [
      `${index === battle.currentIndex ? '▶️' : `${index + 1}.`} ${getEntityName(being.name)}: ${initiativeTotal}`,
      `vida ${getCurrentHp(being)} de ${getMaxHp(being)}`,
      `FRC ${signed(getDefense(being, 'melee'))}`,
      `RES ${signed(getDefense(being, 'magic'))}`,
      ...(effects.length > 0 ? [effects.join(', ')] : []),
    ].join(' · ')
  })
  return { texto: lines.filter(Boolean).join('\n').slice(0, 3900) }
}

export function obeyDiscord(order: OrdemDeCombate, table: BattleTable): BattleAnswer {
  const { controls, beings } = table
  const { battle } = controls
  if (order.acao === 'iniciar') {
    if (battle.order.length > 0) return refuse(`Já há um combate no VTT, na rodada ${battle.round}.`)
    if (beings.length === 0) return refuse('Não há ninguém no mapa do VTT para rolar a iniciativa.')
    controls.start()
    return { texto: 'A iniciativa de todos que estão no mapa foi rolada.' }
  }
  if (battle.order.length === 0) return refuse('Não há combate no VTT agora.')
  if (order.acao === 'encerrar') {
    controls.end()
    return { texto: 'O combate terminou. A vida e os efeitos continuam nas fichas do VTT.' }
  }
  if (order.acao === 'proximo') {
    if (order.rodada !== battle.round || order.vez !== battle.currentIndex) return refuse('A vez já mudou. Use o botão da mensagem mais recente.')
    controls.next()
    return { texto: 'A vez passou.' }
  }
  if (order.acao === 'detalhes') return describe(table)

  const being = beings.find(({ tableId }) => String(tableId) === order.alvo)
  if (!being) return refuse('Essa pessoa saiu do mapa do VTT.')
  const name = getEntityName(being.name)
  switch (order.acao) {
    case 'entrar':
      if (battle.order.some(({ id }) => id === being.tableId)) return refuse(`${name} já está na iniciativa.`)
      controls.enter(being)
      return { texto: `${name} entrou na iniciativa.` }
    case 'remover':
      controls.leave(being.tableId)
      return { texto: `${name} saiu da iniciativa. A figura continua no mapa.` }
    case 'dano': return hurt(table, being, order)
    case 'cura': return heal(table, being, order.valor)
    case 'efeito': return changeEffect(table, being, order)
    case 'defesa': {
      const { atributo } = order
      const valor = atributo === 'DEX' ? getAttributeBonus(being, 'dex') : getDefense(being, atributo === 'FRC' ? 'melee' : 'magic')
      return { texto: '', valor }
    }
  }
}
