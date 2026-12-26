import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connect } from './socket.ts'

class FakeSocket {
  static OPEN = 1
  static all: FakeSocket[] = []
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  sent: string[] = []
  close = vi.fn()
  addEventListener = vi.fn()
  removeEventListener = vi.fn()

  constructor() {
    FakeSocket.all.push(this)
  }

  send(text: string) {
    this.sent.push(text)
  }

  open() {
    this.readyState = FakeSocket.OPEN
    this.onopen?.()
  }

  drop() {
    this.readyState = 3
    this.onclose?.()
  }
}

const last = () => FakeSocket.all.at(-1)!

describe('conexão do Mestre com a mesa', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeSocket.all = []
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
    vi.stubGlobal('window', new EventTarget())
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('avisa cada passo, manda e recebe', () => {
    const onStatus = vi.fn()
    const onMessage = vi.fn()
    const table = connect('ws://mesa', { onStatus, onMessage })
    expect(table.send('chat_message')).toBe(false)
    last().open()
    expect(onStatus.mock.calls.flat()).toEqual(['connecting', 'open'])
    expect(table.send('chat_message', { data: 1 })).toBe(true)
    expect(last().sent).toEqual(['{"type":"chat_message","data":1}'])
    last().onmessage?.({ data: '{"type":"pong"}' })
    last().onmessage?.({ data: 'nada disso' })
    last().onmessage?.({ data: '{"type":"player_left"}' })
    expect(onMessage.mock.calls.flat()).toEqual([{ type: 'player_left' }])
  })

  it('tenta de novo quando a conexão cai, cada vez mais devagar', () => {
    connect('ws://mesa', { onStatus: vi.fn(), onMessage: vi.fn() })
    last().drop()
    vi.advanceTimersByTime(2000)
    expect(FakeSocket.all).toHaveLength(2)
    last().drop()
    vi.advanceTimersByTime(2000)
    expect(FakeSocket.all).toHaveLength(2)
    vi.advanceTimersByTime(1000)
    expect(FakeSocket.all).toHaveLength(3)
  })

  it('não volta depois de fechada', () => {
    const table = connect('ws://mesa', { onStatus: vi.fn(), onMessage: vi.fn() })
    const socket = last()
    table.close()
    socket.open()
    expect(socket.close).toHaveBeenCalled()
    socket.drop()
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.all).toHaveLength(1)
  })
})
