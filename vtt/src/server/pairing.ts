import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { lerPareamento, type Pareamento } from '@coalizao/compartilhado/ligacao.ts'

export interface Pairing {
  link: Pareamento
  opensInternet: boolean
}

export function readPairing(file: string): Pairing | null {
  try {
    const { link, opensInternet } = JSON.parse(readFileSync(file, 'utf8'))
    const valid = lerPareamento(link)
    return valid && { link: valid, opensInternet: opensInternet === true }
  } catch {
    return null
  }
}

export function savePairing(file: string, pairing: Pairing | null) {
  if (!pairing) {
    rmSync(file, { force: true })
    return
  }
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(pairing, null, 2), { mode: 0o600 })
}
