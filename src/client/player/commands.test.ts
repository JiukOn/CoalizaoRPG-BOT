import { describe, expect, it } from 'vitest'
import { playerActionSchema } from '../../protocol/playerActions.ts'
import { parseActionCommand } from './commands.ts'

describe('comandos da conversa', () => {
  it.each([
    ['/r 1d20+3 [Percepção]', { kind: 'roll', count: 1, sides: 20, modifier: 3, label: 'Percepção', secret: false }],
    ['/roll d4', { kind: 'roll', count: 1, sides: 4, modifier: 0, label: '', secret: false }],
    ['/r 99d4', { kind: 'roll', count: 10, sides: 4, modifier: 0, label: '', secret: false }],
    ['/gmroll 1d20-2 Furtividade', { kind: 'roll', count: 1, sides: 20, modifier: -2, label: 'Furtividade', secret: true }],
    ['/oposto Ling Tạw Nìm +3 vs Mutante', { kind: 'opposed', attackerName: 'Ling Tạw Nìm', attackerBonus: 3, defenderName: 'Mutante', defenderBonus: 0 }],
  ])('entende %s', (text, expected) => {
    const action = parseActionCommand(text)
    expect(action).toEqual(expected)
    expect(playerActionSchema.safeParse(action).success).toBe(true)
  })

  it.each(['/r 1d100', 'olá', '/w Mestre oi', '/oposto Ana'])('deixa passar %s', text => {
    expect(parseActionCommand(text)).toBeNull()
  })
})
