import { describe, expect, it } from 'vitest'
import { putRecord, toggleObjective } from './stored.ts'

describe('putRecord', () => {
  it('troca o registro que já existe e guarda o novo no fim', () => {
    const records = [{ id: 1, title: 'A' }, { id: 2, title: 'B' }]
    expect(putRecord(records, { id: 1, title: 'C' })).toEqual([{ id: 1, title: 'C' }, { id: 2, title: 'B' }])
    expect(putRecord(records, { id: 3, title: 'D' })).toHaveLength(3)
  })
})

describe('toggleObjective', () => {
  const quest = {
    id: 'q',
    title: 'Ponte',
    status: 'active',
    objectives: [{ id: 'a', text: 'Ir', completed: true }, { id: 'b', text: 'Voltar', completed: false }],
  }

  it('conclui a missão no último objetivo e reabre ao desmarcar', () => {
    const done = toggleObjective(quest, 'b')
    expect(done.status).toBe('completed')
    expect(toggleObjective(done, 'a').status).toBe('active')
  })

  it('não muda uma missão que fracassou antes do fim', () => {
    expect(toggleObjective({ ...quest, status: 'failed' }, 'a').status).toBe('failed')
  })
})
