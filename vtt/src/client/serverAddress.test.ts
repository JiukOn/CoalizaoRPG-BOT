import { describe, expect, it } from 'vitest'
import { fileUrl, findServer, socketUrl } from './serverAddress.ts'

const address = (protocol: string, hostname: string, port: string, isDev = false) => socketUrl(findServer({ protocol, hostname, port }, isDev))

describe('endereço do servidor da mesa', () => {
  it('usa a porta em que a página foi servida', () => {
    expect(address('http:', '192.168.0.10', '3105')).toBe('ws://192.168.0.10:3105')
  })

  it('vai para a porta 3001 só enquanto alguém programa', () => {
    expect(address('http:', '192.168.0.10', '5173')).toBe('ws://192.168.0.10:5173')
    expect(address('http:', '192.168.0.10', '5173', true)).toBe('ws://192.168.0.10:3001')
  })

  it('usa conexão segura quando a página é segura', () => {
    expect(address('https:', 'mesa.exemplo.com', '')).toBe('wss://mesa.exemplo.com')
  })

  it('procura o servidor na própria máquina quando a página está no GitHub', () => {
    expect(address('https:', 'jiukon.github.io', '')).toBe('ws://localhost:5173')
  })

  it('busca a imagem do mapa no mesmo servidor da mesa', () => {
    expect(fileUrl('/api/map-image/a1', 'ws://192.168.0.10:3001')).toBe('http://192.168.0.10:3001/api/map-image/a1')
    expect(fileUrl('/api/map-image/a1', 'wss://mesa.exemplo.com/')).toBe('https://mesa.exemplo.com/api/map-image/a1')
    expect(fileUrl('data:image/svg+xml,abc', 'ws://localhost:3001')).toBe('data:image/svg+xml,abc')
  })
})
