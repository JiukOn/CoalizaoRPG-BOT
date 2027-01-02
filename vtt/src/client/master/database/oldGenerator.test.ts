import { describe, expect, it } from 'vitest'
import { removeGeneratedBeings } from './oldGenerator.ts'

function storageWith(value: string) {
  const saved = new Map([['vtp_tableEntities', value]])
  return {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, next: string) => { saved.set(key, next) },
    read: () => saved.get('vtp_tableEntities'),
  }
}

describe('removeGeneratedBeings', () => {
  it('removes only the beings made by the old generators', () => {
    const hero = { id: 'ouruen', name: 'Ouruen Pacheco de Merlinda' }
    const noted = { id: 'aladin', name: 'Aladin', notes: 'Gerado pelo Mestre' }
    const storage = storageWith(JSON.stringify([
      { id: '1', name: 'Corvus Vórtice (Tecnomago Renegado)', notes: 'Gerado automaticamente pelo Arquétipo: Tecnomago Renegado' },
      hero,
      { id: '2', name: 'Kael Storm (Elfo Mago Nv 2)', notes: 'Cínico. Tendência: Diplomacia. NPC gerado proceduralmente pelo motor Python para o posto X.' },
      noted,
    ]))
    removeGeneratedBeings(storage)
    expect(JSON.parse(storage.read()!)).toEqual([hero, noted])
  })

  it('leaves damaged data alone', () => {
    const storage = storageWith('{quebrado')
    removeGeneratedBeings(storage)
    expect(storage.read()).toBe('{quebrado')
  })
})
