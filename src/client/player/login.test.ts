import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanCode, findHeroes, getTableUrl, joinTable, readInvite, type TableAddress } from './login.ts'

const page = { secure: false, host: 'localhost', port: '3001' }
const address: TableAddress = { mode: 'local', host: '192.168.0.10', port: '3001', relay: '', custom: '' }

class FakeSocket {
  static last: FakeSocket
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  sent: unknown[] = []
  close = vi.fn()

  constructor() {
    FakeSocket.last = this
  }

  send(text: string) {
    this.sent.push(JSON.parse(text))
  }

  answer(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
}

describe('endereço da mesa', () => {
  it('lê o convite na busca e no hash', () => {
    expect(readInvite({ search: '?code=gh4k9x&server=ws://mesa:3001', hash: '' })).toEqual({ code: 'GH4K9X', name: '', server: 'ws://mesa:3001' })
    expect(readInvite({ search: '', hash: '#/player?room=ab-12cd9' })).toMatchObject({ code: 'AB12CD' })
    expect(cleanCode('a b')).toBe('AB')
  })

  it('monta o endereço da rede local e exige ws nos outros', () => {
    expect(getTableUrl(address, page)).toBe('ws://192.168.0.10:3001')
    expect(getTableUrl({ ...address, mode: 'relay', relay: ' wss://sala.app ' }, page)).toBe('wss://sala.app')
    expect(() => getTableUrl({ ...address, host: ' ' }, page)).toThrow('Informe o endereço')
    expect(() => getTableUrl({ ...address, mode: 'custom', custom: 'http://sala.app' }, page)).toThrow('wss://')
  })
})

describe('entrada na mesa', () => {
  beforeEach(() => { vi.stubGlobal('WebSocket', FakeSocket) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('busca os heróis e fecha a conexão', async () => {
    const heroes = findHeroes('ws://mesa', 'GH4K9X')
    const socket = FakeSocket.last
    socket.onopen?.()
    expect(socket.sent).toEqual([{ type: 'get_characters', campaignCode: 'GH4K9X' }])
    socket.answer({ type: 'pong' })
    socket.answer({ type: 'character_list', characters: ['Aladin', { id: 7, name: 'Kalina', hasPassword: true }] })
    expect(await heroes).toEqual([{ id: 'Aladin', name: 'Aladin' }, { id: 7, name: 'Kalina', hasPassword: true }])
    expect(socket.close).toHaveBeenCalled()
  })

  it('entra com a conexão aberta e guarda as anotações', async () => {
    const joining = joinTable('ws://mesa', 'GH4K9X', { id: 7, name: ' Kalina ' }, 'segredo')
    const socket = FakeSocket.last
    socket.onopen?.()
    expect(socket.sent).toEqual([{ type: 'join', playerName: 'Kalina', campaignCode: 'GH4K9X', characterId: 7, characterPassword: 'segredo' }])
    socket.answer({ type: 'welcome', playerId: 'p1', notes: 'pista' })
    expect(await joining).toMatchObject({ playerId: 'p1', playerName: 'Kalina', characterId: 7, notes: 'pista' })
    expect(socket.close).not.toHaveBeenCalled()
  })

  it('conta por que não entrou', async () => {
    const refused = joinTable('ws://mesa', 'GH4K9X', { id: 7, name: 'Kalina' }, 'errada')
    FakeSocket.last.answer({ type: 'error', message: 'Senha incorreta.' })
    await expect(refused).rejects.toThrow('Senha incorreta.')

    const dropped = findHeroes('ws://mesa', 'GH4K9X')
    FakeSocket.last.onclose?.()
    await expect(dropped).rejects.toThrow('encerrou a conexão')
  })
})
