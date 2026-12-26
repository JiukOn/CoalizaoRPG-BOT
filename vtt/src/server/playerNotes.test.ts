import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createPlayerNotes } from './playerNotes.ts'

function openFolders() {
  const root = mkdtempSync(join(tmpdir(), 'vtt-notas-'))
  const old = join(root, 'antigas')
  const keepOld = (code: string, notes: string, savedAt: string) => {
    mkdirSync(join(old, code), { recursive: true })
    writeFileSync(join(old, code, 'Ana_notes.json'), JSON.stringify({ playerName: 'Ana', notes, savedAt }))
  }
  return { notes: createPlayerNotes(join(root, 'anotacoes'), old), keepOld }
}

describe('anotações do jogador', () => {
  it('devolve o que foi guardado, sem misturar os jogadores', () => {
    const { notes } = openFolders()
    notes.save('João das Neves', 'A chave está no poço.')
    expect(notes.load('joão das neves')).toBe('A chave está no poço.')
    expect(notes.load('Ana')).toBe('')
    notes.save('../../fora', 'preso na pasta')
    expect(notes.load('../../fora')).toBe('preso na pasta')
  })

  it('aproveita a anotação mais nova do formato antigo', () => {
    const { notes, keepOld } = openFolders()
    keepOld('AAA111', 'velha', '2026-01-01T00:00:00Z')
    keepOld('BBB222', 'recente', '2026-02-01T00:00:00Z')
    expect(notes.load('Ana')).toBe('recente')
    notes.save('Ana', 'nova')
    expect(notes.load('Ana')).toBe('nova')
  })
})
