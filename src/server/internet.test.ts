import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InternetStatus } from '../protocol/internet.ts'
import { createInternet } from './internet.ts'

const ADDRESS = 'https://mesa-de-teste.trycloudflare.com'
let folder: string
let changes: InternetStatus[]

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'vtt-tunel-'))
  changes = []
})
afterEach(() => { rmSync(folder, { recursive: true, force: true }) })

function openWith(script: string, timeout?: number) {
  const program = join(folder, 'programa')
  writeFileSync(program, `#!${process.execPath}\n${script}`, { mode: 0o755 })
  return createInternet({ port: 1, folder, timeout, onChange: status => changes.push(status), prepare: async () => program })
}

const lastState = () => changes.at(-1)?.state
const reaches = (state: InternetStatus['state']) => vi.waitFor(() => expect(lastState()).toBe(state), 5000)

describe.skipIf(process.platform === 'win32')('mesa na internet', () => {
  it('só mostra o link depois que o túnel conecta e o fecha a pedido', async () => {
    const internet = openWith(`
      console.error('Requesting https://api.trycloudflare.com/tunnel')
      console.error('| ${ADDRESS} |')
      setTimeout(() => console.error('INF Registered tunnel connection'), 50)
      setInterval(() => {}, 1000)
    `)
    expect(internet.status()).toEqual({ state: 'closed' })
    const work = internet.open()
    await reaches('open')
    expect(changes).toEqual([{ state: 'opening' }, { state: 'open', address: ADDRESS }])
    internet.close()
    await work
    expect(internet.status()).toEqual({ state: 'closed' })
  })

  it('avisa quando o túnel não abre, demora ou cai', async () => {
    await openWith('process.exit(1)').open()
    expect(lastState()).toBe('failed')
    await openWith('setInterval(() => {}, 1000)', 300).open()
    expect(lastState()).toBe('failed')
    await openWith(`console.error('${ADDRESS} Registered tunnel connection'); setTimeout(() => process.exit(1), 100)`).open()
    expect(changes.slice(-2)).toEqual([{ state: 'open', address: ADDRESS }, { state: 'failed', message: expect.stringContaining('caiu') }])
  })
})
