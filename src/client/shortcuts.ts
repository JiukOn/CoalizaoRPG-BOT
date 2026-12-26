import { ATTRIBUTE_KEYS, getAttributeBonus, type Attribute } from '../rules/attributes.ts'
import type { Entity } from '../rules/entity.ts'
import { saveToStorage } from './storage.ts'

export interface Shortcut {
  id: number
  label: string
  command: string
}

const STORAGE_KEY = 'vtt_hotbar_slots'
const VARIABLE = /\+([a-z]{3})\b/gi

export const DEFAULT_SHORTCUTS: Shortcut[] = [
  { id: 1, label: 'Ataque FRC', command: '/r 1d20+frc [Ataque FRC]' },
  { id: 2, label: 'Disparo DEX', command: '/r 1d20+dex [Disparo DEX]' },
  { id: 3, label: 'Canalização INT', command: '/r 1d20+int [Canalização INT]' },
  { id: 4, label: 'Teste RES', command: '/r 1d20+res [Defesa RES]' },
  { id: 5, label: 'Percepção PRE', command: '/r 1d20+pre [Percepção PRE]' },
  { id: 6, label: 'Social CRM', command: '/r 1d20+crm [Lábia CRM]' },
  { id: 7, label: 'Dano 2d4', command: '/r 2d4 [Dano]' },
  { id: 8, label: 'Dano 4d4', command: '/r 4d4 [Dano Pesado]' },
  { id: 9, label: 'Rolagem D20', command: '/r 1d20 [Rolagem Livre]' },
]

const isAttribute = (key: string): key is Attribute => (ATTRIBUTE_KEYS as readonly string[]).includes(key)

export function fillAttributes(command: string, being: Entity | null | undefined): string {
  return command.replace(VARIABLE, (text, name: string) => {
    const key = name.toLowerCase()
    if (!isAttribute(key)) return text
    const bonus = getAttributeBonus(being, key)
    return bonus < 0 ? String(bonus) : `+${bonus}`
  })
}

export function loadShortcuts(): Shortcut[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return Array.isArray(saved) && saved.length === DEFAULT_SHORTCUTS.length ? saved : DEFAULT_SHORTCUTS
  } catch {
    return DEFAULT_SHORTCUTS
  }
}

export const saveShortcuts = (shortcuts: Shortcut[]) => saveToStorage(STORAGE_KEY, shortcuts)
