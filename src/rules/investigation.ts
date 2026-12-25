import { getAttributeBonus } from './attributes.ts'
import type { Attribute } from './attributes.ts'
import { rollDice } from './dice.ts'
import { rollTest } from './effects.ts'
import type { Entity } from './entity.ts'

export const INVESTIGATIONS = [
  { id: 'place', label: 'Ambiente', attributes: ['pre', 'int'], hint: 'Objetos, entradas secretas e armadilhas' },
  { id: 'person', label: 'Pessoa', attributes: ['crm', 'int'], hint: 'Mentiras, intenções e sentimentos' },
  { id: 'text', label: 'Texto', attributes: ['int'], hint: 'Livros, runas e enigmas' },
  { id: 'logic', label: 'Lógica', attributes: ['int'], hint: 'Ligar pistas ou achar um culpado' },
  { id: 'secret', label: 'Suportar segredo', attributes: ['res'], hint: 'Resistir a informações perturbadoras' },
] as const satisfies { id: string; label: string; attributes: Attribute[]; hint: string }[]

export const DIFFICULTIES = [
  { minimum: 18, label: 'Oculta ou proibida' },
  { minimum: 16, label: 'Complexa' },
  { minimum: 12, label: 'Comum' },
  { minimum: 8, label: 'Muito fácil' },
] as const

function readRoll(roll: number, total: number): string {
  if (roll === 1) {
    return `Desastre: pista falsa, armadilha ou trauma. Se for trauma, o Mestre usa 1d20 = ${rollDice(1, 20)[0]} para escolher um efeito psicológico leve.`
  }
  if (roll <= 5) return 'A pista vem incompleta ou é mal interpretada.'
  if (roll <= 8) return 'A pista é vaga e pede uma nova ação.'
  const reached = DIFFICULTIES.find(difficulty => total >= difficulty.minimum)
  return reached ? `Alcança a dificuldade ${reached.minimum}, ${reached.label.toLowerCase()}.` : 'Não alcança nenhuma dificuldade.'
}

export function investigate(entity: Entity, id: string, attribute: Attribute, options: { advantage?: boolean; disadvantage?: boolean } = {}) {
  const kind = INVESTIGATIONS.find(option => option.id === id) ?? INVESTIGATIONS[0]
  const test = rollTest(entity, { attribute, action: 'investigation', ...options })
  const bonus = getAttributeBonus(entity, attribute) + test.modifier
  const total = test.roll + bonus
  return { ...test, bonus, total, message: `Investigação, ${kind.label.toLowerCase()} (${attribute.toUpperCase()}): ${test.roll} + ${bonus} = ${total}. ${readRoll(test.roll, total)}` }
}
