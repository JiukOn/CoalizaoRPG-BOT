import { describe, expect, it } from 'vitest'
import { summarize, toAttackEntry, toDiceEntries } from './tableLog.ts'

describe('registro da mesa', () => {
  it('guarda cada dado da rolagem', () => {
    const entries = toDiceEntries({ author: 'Ethan', diceType: '2d20', raw: [4, 16], result: 20 }, 1)
    expect(entries.map(entry => [entry.who, entry.sides, entry.value])).toEqual([['Ethan', 20, 4], ['Ethan', 20, 16]])
  })

  it('ignora rolagens sem número', () => {
    expect(toDiceEntries({ diceType: 'd20' }, 1)).toEqual([])
  })

  it('soma só o dano dos ataques que acertaram', () => {
    const summary = summarize([
      toAttackEntry({ attacker: 'Ravi', target: 'Abismo', attackRoll: 20, hit: true, damage: 7 }, 1),
      toAttackEntry({ attacker: 'Ravi', target: 'Abismo', attackRoll: 3, hit: false, damage: 5 }, 2),
      toAttackEntry({ attacker: 'Abismo', target: 'Ravi', attackRoll: 12, hit: true, damage: 9 }, 3),
    ])
    expect(summary).toMatchObject({ damage: 16, attacks: 3, hits: 2, criticals: 1, average: null })
    expect(summary.strongest).toEqual([{ who: 'Abismo', damage: 9 }, { who: 'Ravi', damage: 7 }])
  })

  it('calcula a média só com os d20', () => {
    const entries = [...toDiceEntries({ diceType: 'd20', raw: [10, 15] }, 1), ...toDiceEntries({ diceType: 'd4', raw: [1] }, 1)]
    expect(summarize(entries)).toMatchObject({ rolls: 2, average: 12.5 })
  })
})
