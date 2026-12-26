import { describe, expect, it } from 'vitest'
import { isLocalRequest } from './localAccess.ts'

const request = (headers: Record<string, string>, remoteAddress = '127.0.0.1') => ({ headers, socket: { remoteAddress } })

describe('acesso da máquina do Mestre', () => {
  it('aceita as páginas da própria mesa', () => {
    expect(isLocalRequest(request({ host: 'localhost:3001' }))).toBe(true)
    expect(isLocalRequest(request({ host: 'localhost:3001', origin: 'http://localhost:5173' }, '::1'))).toBe(true)
    expect(isLocalRequest(request({ host: '127.0.0.1:3001', origin: 'https://jiukon.github.io' }))).toBe(true)
  })

  it('recusa outro site aberto no navegador do Mestre', () => {
    expect(isLocalRequest(request({ host: 'localhost:3001', origin: 'https://site-qualquer.com' }))).toBe(false)
    expect(isLocalRequest(request({ host: 'site-qualquer.com:3001', origin: 'http://site-qualquer.com:3001' }))).toBe(false)
    expect(isLocalRequest(request({ host: 'localhost:3001', origin: 'null' }))).toBe(false)
  })

  it('recusa quem chega por túnel ou de outra máquina', () => {
    expect(isLocalRequest(request({ host: 'localhost:3001', 'x-forwarded-for': '203.0.113.7' }))).toBe(false)
    expect(isLocalRequest(request({ host: '192.168.0.5:3001' }, '192.168.0.9'))).toBe(false)
  })
})
