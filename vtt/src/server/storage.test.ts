import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { inflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBackups } from './backups.ts'
import { openSessionLog } from './sessionLog.ts'
import { createZip } from './zip.ts'

let root: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'vtt-')) })
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

const attack = { session_code: 'ABC', round_number: 2, attacker: 'Polaris', target: 'Lobo', action_type: 'melee', dice_result: 20, damage_dealt: 9, is_crit: true }

describe('histórico da sessão', () => {
  it('soma combate e dados só da sessão pedida', () => {
    const log = openSessionLog(join(root, 'data', 'sessoes.db'))
    log.logCombat(attack)
    log.logCombat({ ...attack, session_code: 'OUTRA' })
    for (const result of [20, 5]) log.logDice({ session_code: 'ABC', author: 'Violet', dice_type: 'd20', result, bonus: 0, total: result })
    expect(log.stats('ABC')).toMatchObject({
      total_combat_actions: 1, total_damage_dealt: 9, total_crits: 1, total_dice_rolls: 2, avg_d20: 12.5,
      top_damage_dealer: 'Polaris', top_roller: 'Violet', history_logs: [{ round_number: 2, target: 'Lobo' }],
    })
    expect(log.stats('VAZIA')).toMatchObject({ total_combat_actions: 0, top_damage_dealer: 'Nenhum' })
    log.close()
  })

  it('traz o histórico do banco antigo sem mexer nele', () => {
    const legacyFile = join(root, 'coalizao.db')
    const old = openSessionLog(legacyFile)
    old.logCombat(attack)
    old.close()
    const log = openSessionLog(join(root, 'data', 'sessoes.db'), legacyFile)
    log.logCombat(attack)
    expect(log.stats('ABC').total_combat_actions).toBe(2)
    log.close()
    const legacy = new DatabaseSync(legacyFile)
    expect(legacy.prepare('SELECT COUNT(*) AS n FROM combat_logs').get()).toEqual({ n: 1 })
    legacy.close()
  })
})

describe('cópias do acervo', () => {
  it('guarda fichas e saves, sem copiar as cópias antigas', () => {
    for (const folder of ['infodata/items', 'saves/backups']) mkdirSync(join(root, 'database', folder), { recursive: true })
    writeFileSync(join(root, 'database/infodata/items/espada.json'), '{}')
    writeFileSync(join(root, 'database/saves/notas.json'), '{}')
    const backups = createBackups(root)
    const first = backups.create('Campanha da Coalizão')
    expect(first.total_files_archived).toBe(2)
    expect(first.backup_file).toMatch(/Campanha_da_Coalizao_\d{14}\.vttpack$/)
    expect(existsSync(join(root, first.backup_file))).toBe(true)
    expect(backups.create('Outra').total_files_archived).toBe(2)
    expect(backups.list()).toHaveLength(2)
  })

  it('grava o conteúdo comprimido que o zip declara', () => {
    const zip = createZip([{ name: 'a.txt', data: Buffer.from('coalizão') }])
    const size = zip.readUInt32LE(18)
    expect(inflateRawSync(zip.subarray(35, 35 + size)).toString()).toBe('coalizão')
  })
})
