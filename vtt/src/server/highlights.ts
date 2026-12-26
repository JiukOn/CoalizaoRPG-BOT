import type { Acontecimento } from '@coalizao/compartilhado/mensagens.ts'
import { getCurrentHp } from '../rules/attributes.ts'
import { isUnconscious } from '../rules/nearDeath.ts'
import { getI18nText } from '../rules/text.ts'
import type { Outcome } from './actionContext.ts'
import { isHero, listEntities } from './gameState.ts'
import type { Room } from './room.ts'

interface Quest {
  id?: unknown
  title?: unknown
  description?: unknown
  status?: unknown
  objectives?: { id?: unknown, text?: unknown, completed?: boolean }[]
}

interface Reveal {
  type: 'handout_reveal' | 'scene_reveal'
  data: Record<string, unknown>
}

export type HeroMarks = Map<string, { level: number, isDown: boolean }>

const MAX_TITLE = 250
const MAX_TEXT = 1400
const ENDINGS: Record<string, string> = { completed: 'Missão concluída', failed: 'Missão fracassada' }

const read = (value: unknown) => getI18nText(value).trim()

function shorten(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit - 1).trimEnd()}…`
}

function note(tipo: Acontecimento['tipo'], title: string, text = ''): Acontecimento {
  return { tipo, titulo: shorten(title, MAX_TITLE), ...(text && { texto: shorten(text, MAX_TEXT) }) }
}

export const describeCritical = (name: string) => note('critico', `${name} tirou 20 no d20`)

export function isCritical({ lines, event }: Outcome): boolean {
  return lines.some(({ roll }) => roll?.classification?.type === 'critical' && roll.diceType.includes('d20')) || (event as { attackRoll?: number } | undefined)?.attackRoll === 20
}

export function tellQuests(room: Pick<Room, 'quests' | 'tellHighlight'>, next: Quest[]) {
  const before = new Map((room.quests as Quest[]).map(quest => [quest.id, quest]))
  for (const quest of next) {
    const title = read(quest.title)
    if (!title) continue
    const old = before.get(quest.id)
    const ending = ENDINGS[String(quest.status)]
    if (!old) {
      room.tellHighlight(note('missao', `${ending ?? 'Nova missão'}: ${title}`, read(quest.description)))
      continue
    }
    if (ending && old.status !== quest.status) {
      room.tellHighlight(note('missao', `${ending}: ${title}`))
      continue
    }
    for (const objective of quest.objectives ?? []) {
      const wasDone = old.objectives?.find(({ id }) => id === objective.id)?.completed
      if (objective.completed && !wasDone) room.tellHighlight(note('missao', `Objetivo cumprido em ${title}: ${read(objective.text)}`))
    }
  }
}

export function tellReveal(room: Pick<Room, 'revealed' | 'tellHighlight'>, { type, data }: Reveal) {
  const title = read(data.title)
  const isScene = type === 'scene_reveal'
  const text = [data.subtitle, data.author && `Por ${read(data.author)}`, isScene ? data.description : data.content].map(read).filter(Boolean).join('\n')
  const key = JSON.stringify([type, title, text])
  if (!title || room.revealed.has(key)) return
  room.revealed.add(key)
  room.tellHighlight(isScene ? note('cena', `Cena: ${title}`, text) : note('documento', `Documento revelado: ${title}`, text))
}

export function watchHeroes(room: Pick<Room, 'gameState' | 'heroMarks' | 'tellHighlight'>) {
  for (const hero of listEntities(room.gameState)) {
    if (!isHero(hero) || hero.id == null) continue
    const key = String(hero.id)
    const old = room.heroMarks.get(key)
    const mark = { level: Number(hero.level) || 1, isDown: getCurrentHp(hero) <= 0 && isUnconscious(hero) }
    room.heroMarks.set(key, mark)
    if (!old) continue
    const name = read(hero.name)
    if (mark.level > old.level) room.tellHighlight(note('nivel', `${name} chegou ao nível ${mark.level}`))
    if (mark.isDown && !old.isDown) room.tellHighlight(note('queda', `${name} caiu e está em Quase Morte`))
  }
}
