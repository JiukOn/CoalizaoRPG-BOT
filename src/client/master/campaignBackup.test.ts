import { describe, expect, it } from 'vitest'
import { describeBackup, isCampaignKey, parseBackup, readCampaignStorage } from './campaignBackup.ts'

function fakeStorage(entries: Record<string, string>): Storage {
  const map = new Map(Object.entries(entries))
  return {
    get length() { return map.size },
    key: index => [...map.keys()][index] ?? null,
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value) },
    removeItem: key => { map.delete(key) },
    clear: () => map.clear(),
  }
}

describe('backup da campanha', () => {
  it('guarda toda chave do VTT, inclusive as que ainda não existem', () => {
    const storage = fakeStorage({
      vtp_tableEntities: '[1]',
      vtt_campaign_journal: '[2]',
      'vtp-seed-version': '12.3.0',
      vtt_algo_novo: 'x',
      outro_site: 'y',
    })
    expect(readCampaignStorage(storage)).toEqual({
      vtp_tableEntities: '[1]',
      vtt_campaign_journal: '[2]',
      'vtp-seed-version': '12.3.0',
      vtt_algo_novo: 'x',
    })
  })

  it('deixa de fora o que pertence só ao computador', () => {
    expect(isCampaignKey('vtp-is-master')).toBe(false)
    expect(isCampaignKey('vtp_relayUrl')).toBe(false)
    expect(isCampaignKey('vtt_error_log')).toBe(false)
  })

  it('aceita o formato atual como completo', () => {
    const text = JSON.stringify({
      app: 'vtt-coalizao',
      format: 2,
      exportedAt: '2026-12-25T00:00:00.000Z',
      tables: { maps: [{ id: 1 }] },
      storage: { vtp_tableEntities: '[{},{}]' },
    })
    const parsed = parseBackup(text)
    expect(parsed.complete).toBe(true)
    expect(describeBackup(parsed)).toContain('Na mesa: 2')
  })

  it('converte o pacote .coalizao antigo sem apagar o que ele não guarda', () => {
    const parsed = parseBackup(JSON.stringify({
      app: 'VTT Coalizao',
      version: '1.0.0',
      data: { maps: [{ id: 1 }], characters: [], quests: [{ id: 'q' }], handouts: [] },
    }))
    expect(parsed.complete).toBe(false)
    expect(parsed.backup.tables).toEqual({ maps: [{ id: 1 }], characters: [] })
    expect(parsed.backup.storage).toEqual({ vtt_campaign_quests: '[{"id":"q"}]' })
  })

  it('converte o JSON antigo da tela Campanha', () => {
    const parsed = parseBackup(JSON.stringify({
      version: '1.0.0',
      campaigns: [null],
      characters: [{ id: 3 }],
      npcs: [{ id: 4 }],
    }))
    expect(parsed.complete).toBe(false)
    expect(parsed.backup.tables).toEqual({ campaigns: [], characters: [{ id: 3 }], npcs: [{ id: 4 }] })
  })

  it.each([
    ['texto solto', 'O arquivo está corrompido'],
    ['[]', 'não é um backup'],
    ['{"app":"outro","data":{}}', 'não é um backup'],
    ['{"app":"vtt-coalizao","format":9}', 'versão mais nova'],
    ['{"app":"vtt-coalizao","format":2}', 'incompleto ou danificado'],
  ])('recusa %s', (text, message) => {
    expect(() => parseBackup(text)).toThrow(message)
  })
})
