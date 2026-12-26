import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { watchLiveness } from './liveness.ts'

let page: EventTarget & { visibilityState: string }
let socket: EventTarget & { readyState: number, send: ReturnType<typeof vi.fn> }
const onDead = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  onDead.mockClear()
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  socket = Object.assign(new EventTarget(), { readyState: 1, send: vi.fn() })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('WebSocket', { OPEN: 1 })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const watch = () => watchLiveness(socket as unknown as WebSocket, onDead)

it('percebe a conexão que morreu sem avisar', () => {
  watch()
  vi.advanceTimersByTime(12_000)
  expect(socket.send).toHaveBeenCalled()
  expect(onDead).not.toHaveBeenCalled()
  vi.advanceTimersByTime(9000)
  expect(onDead).toHaveBeenCalledOnce()
})

it('mantém a conexão que responde', () => {
  watch()
  socket.send.mockImplementation(() => socket.dispatchEvent(new Event('message')))
  vi.advanceTimersByTime(120_000)
  expect(onDead).not.toHaveBeenCalled()
})

it('espera a tela voltar e então confere logo', () => {
  watch()
  page.visibilityState = 'hidden'
  vi.advanceTimersByTime(60_000)
  expect(onDead).not.toHaveBeenCalled()
  page.visibilityState = 'visible'
  page.dispatchEvent(new Event('visibilitychange'))
  expect(socket.send).toHaveBeenCalledWith('{"type":"ping"}')
  vi.advanceTimersByTime(9000)
  expect(onDead).toHaveBeenCalledOnce()
})
