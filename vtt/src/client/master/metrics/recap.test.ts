import { describe, expect, it } from 'vitest'
import { buildRecap, toRecapText } from './recap.ts'
import type { LogEntry } from './tableLog.ts'

const NOW = new Date(2026, 11, 25, 20).getTime()
const YESTERDAY = new Date(2026, 11, 24, 20).getTime()

const attack = (at: number, who: string, damage: number): LogEntry => ({
  kind: 'attack', at, who, target: 'Lobo', round: 1, damage, critical: false,
})
const roll = (at: number, value: number, sides = 20): LogEntry => ({ kind: 'dice', at, who: 'Ethan', sides, value })

describe('resumo da sessão', () => {
  it('conta só o que aconteceu hoje', () => {
    const recap = buildRecap([attack(YESTERDAY, 'Ethan', 30), attack(NOW, 'Ling', 4), roll(YESTERDAY, 20), roll(NOW, 1)], NOW)
    expect(recap).toMatchObject({ damage: 4, attacks: 1, rolls: 1, natural20: 0, natural1: 1 })
  })

  it('acha o golpe mais forte', () => {
    const recap = buildRecap([attack(NOW, 'Ling', 4), attack(NOW, 'Ethan', 9), attack(NOW, 'Lina', 2)], NOW)
    expect(recap.strongest?.who).toBe('Ethan')
    expect(toRecapText(recap)).toContain('Golpe mais forte: 9 de dano, de Ethan em Lobo')
  })

  it('ignora o 20 de dados que não são d20 e não inventa nada sem registro', () => {
    expect(buildRecap([roll(NOW, 20, 100)], NOW).natural20).toBe(0)
    expect(buildRecap([], NOW)).toEqual({ damage: 0, attacks: 0, rolls: 0, natural20: 0, natural1: 0, strongest: null })
  })
})
