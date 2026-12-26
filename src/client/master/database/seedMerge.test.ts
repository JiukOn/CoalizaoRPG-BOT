import { describe, it, expect } from 'vitest'
import { applyIdAliases, mergeSeed, toBaseline } from './seedMerge.ts'

const base = { id: 'ravi', name: 'Ravi', level: 7, isCustom: 0 }
const next = { ...base, level: 8 }

describe('seedMerge', () => {
  it('updates untouched records and keeps edited ones', () => {
    const baseline = toBaseline([base])
    expect(mergeSeed({ existing: [base], incoming: [next], baseline }).put).toEqual([next])
    expect(mergeSeed({ existing: [{ ...base, hp: 3 }], incoming: [next], baseline }).put).toEqual([])
    expect(mergeSeed({ existing: [{ ...base, level: 9 }], incoming: [next], baseline }).put).toEqual([])
  })

  it('does not bring back deleted records but adds new ones', () => {
    const extra = { id: 'novo', isCustom: 0 }
    expect(mergeSeed({ existing: [], incoming: [next, extra], baseline: toBaseline([base]) }).put).toEqual([extra])
  })

  it('protects heroes and edited records when there is no baseline', () => {
    expect(mergeSeed({ existing: [base], incoming: [next], keepWithoutBaseline: true })).toEqual({ put: [], remove: [] })
    expect(mergeSeed({ existing: [{ ...base, isCustom: 1 }], incoming: [next] }).put).toEqual([])
    expect(mergeSeed({ existing: [base], incoming: [next] }).put).toEqual([next])
  })

  it('never removes custom records', () => {
    expect(mergeSeed({ existing: [{ id: 1, isCustom: 1 }, { id: 'velho', isCustom: 0 }], incoming: [] }).remove).toEqual(['velho'])
  })

  it('renames the class of kept heroes', () => {
    const aliases = { skills: {}, items: {}, classes: { merchant: 'sales_person' } }
    expect(applyIdAliases({ id: 'kalina', classId: 'merchant' }, aliases).classId).toBe('sales_person')
    expect(applyIdAliases({ id: 'ana', classId: 'monk' }, aliases).classId).toBe('monk')
  })

  it('renames ids inside nested structures only', () => {
    const aliases = { skills: { sorte: 'luck' }, items: { a: 'b' }, classes: {} }
    const record = { id: 'sorte', abilities: { active: { 1: 'sorte' } }, inventory: { 1: 'a' } }
    expect(applyIdAliases(record, aliases)).toEqual({ id: 'sorte', abilities: { active: { 1: 'luck' } }, inventory: { 1: 'b' } })
  })
})
