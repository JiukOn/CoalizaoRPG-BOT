import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

interface SavedNotes {
  playerName: string
  notes: string
  savedAt: string
}

function fileNameOf(playerName: string) {
  const safe = playerName.toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60)
  return `${safe.replace(/^_+$/, '') || 'jogador'}.json`
}

function readNotes(file: string): SavedNotes | null {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    return typeof saved?.notes === 'string' ? saved : null
  } catch {
    return null
  }
}

function findOldNotes(folder: string, playerName: string): SavedNotes | null {
  if (!existsSync(folder)) return null
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('_notes.json'))
    .map(file => readNotes(join(folder, file)))
    .filter(saved => saved?.playerName?.toLowerCase() === playerName.toLowerCase())
    .sort((a, b) => String(b?.savedAt).localeCompare(String(a?.savedAt)))[0] ?? null
}

export function createPlayerNotes(folder: string, oldFolder: string) {
  return {
    load(playerName: string): string {
      const saved = readNotes(join(folder, fileNameOf(playerName))) ?? findOldNotes(oldFolder, playerName)
      return saved?.notes ?? ''
    },

    save(playerName: string, notes: string) {
      mkdirSync(folder, { recursive: true })
      const saved: SavedNotes = { playerName, notes, savedAt: new Date().toISOString() }
      writeFileSync(join(folder, fileNameOf(playerName)), JSON.stringify(saved, null, 2))
    },
  }
}
