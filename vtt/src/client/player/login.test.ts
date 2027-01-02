import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanCode, getTableUrl, joinTable, readEntry, readInvite, type TableAddress } from './login.ts'

const page = { secure: false, host: 'localhost', port: '3001' }
const address: TableAddress = { host: '192.168.0.10', port: '3001', isOnline: false, online: '' }

class FakeSocket {
  static last: FakeSocket
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  sent: unknown[] = []
  close = vi.fn()
  addEventListener = vi.fn()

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
    expect(readInvite({ search: '?code=gh4k9x&server=ws://mesa:3001', hash: '' })).toEqual({ code: 'GH4K9X', server: 'ws://mesa:3001', ticket: '' })
    expect(readInvite({ search: '?code=gh4k9x', hash: '#entrada=ab-C_1' })).toMatchObject({ code: 'GH4K9X', ticket: 'ab-C_1' })
    expect(readInvite({ search: '', hash: '#/player?room=ab-12cd9' })).toMatchObject({ code: 'AB12CD' })
    expect(cleanCode('a b')).toBe('AB')
  })

  it('monta o endereço da rede local', () => {
    expect(getTableUrl(address, page)).toBe('ws://192.168.0.10:3001')
    expect(() => getTableUrl({ ...address, host: ' ' }, page)).toThrow('Informe o endereço')
  })

  it('aceita o link da mesa hospedada do jeito que ele vier', () => {
    const online = (text: string) => getTableUrl({ ...address, isOnline: true, online: text }, page)
    expect(online(' https://mesa.app/player.html?code=GH4K9X ')).toBe('wss://mesa.app')
    expect(online('mesa.app')).toBe('wss://mesa.app')
    expect(online('ws://10.0.0.2:4000')).toBe('ws://10.0.0.2:4000')
    expect(() => online('')).toThrow('Cole o link')
    expect(() => online('ftp://mesa.app')).toThrow('Cole o link')
  })
})

describe('entrada na mesa', () => {
  const memory = () => {
    const values = new Map<string, string>()
    return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
  }
  const login = { username: 'Kalina', password: 'segredo' }

  beforeEach(() => {
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.stubGlobal('localStorage', memory())
    vi.stubGlobal('sessionStorage', memory())
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('entra com usuário e senha, sem guardar a senha, e volta sozinho ao recarregar', async () => {
    const joining = joinTable('ws://mesa', 'GH4K9X', login)
    const socket = FakeSocket.last
    socket.onopen?.()
    expect(socket.sent).toEqual([{ type: 'join', campaignCode: 'GH4K9X', ...login }])
    socket.answer({ type: 'welcome', playerId: 'p1', playerName: 'Kalina Amster', characterId: 7, pass: 'passe', notes: 'pista' })
    const session = await joining
    expect(session).toMatchObject({ playerId: 'p1', playerName: 'Kalina Amster', characterId: 7, notes: 'pista' })
    expect(JSON.stringify({ ...session, ws: null })).not.toContain('segredo')
    expect(socket.close).not.toHaveBeenCalled()
    expect(readEntry({ code: 'GH4K9X', ticket: '' })).toEqual({ url: 'ws://mesa', code: 'GH4K9X', pass: 'passe', ticket: '' })
    expect(readEntry({ code: 'OUTRA1', ticket: '' })).toBeNull()
    expect(readEntry({ code: 'GH4K9X', ticket: 'novo' })).toBeNull()
  })

  it('conta por que não entrou', async () => {
    const refused = joinTable('ws://mesa', 'GH4K9X', login)
    FakeSocket.last.answer({ type: 'error', message: 'Senha incorreta.' })
    await expect(refused).rejects.toThrow('Senha incorreta.')

    const dropped = joinTable('ws://mesa', 'GH4K9X', login)
    FakeSocket.last.onclose?.()
    await expect(dropped).rejects.toThrow('encerrou a conexão')
  })
})
