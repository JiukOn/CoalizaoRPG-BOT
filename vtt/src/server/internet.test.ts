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

function openWith(script: string, options: Partial<Parameters<typeof createInternet>[0]> = {}) {
  const program = join(folder, 'programa')
  writeFileSync(program, `#!${process.execPath}\n${script}`, { mode: 0o755 })
  return createInternet({ port: 1, folder, ...options, onChange: status => changes.push(status), prepare: async () => program })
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
    await openWith('setInterval(() => {}, 1000)', { timeout: 300 }).open()
    expect(lastState()).toBe('failed')
  })

  it('cria outro link quando o túnel cai e avisa que ele mudou', async () => {
    const counter = join(folder, 'vezes')
    const internet = openWith(`
      const fs = require('node:fs')
      fs.appendFileSync(${JSON.stringify(counter)}, 'x')
      const count = fs.readFileSync(${JSON.stringify(counter)}, 'utf8').length
      console.error('https://mesa-' + count + '.trycloudflare.com Registered tunnel connection')
      if (count === 1) setTimeout(() => process.exit(1), 100)
      else setInterval(() => {}, 1000)
    `, { retries: [10] })
    const work = internet.open()
    await vi.waitFor(() => expect(internet.status()).toEqual({ state: 'open', address: 'https://mesa-2.trycloudflare.com', isReplaced: true }), 5000)
    expect(changes[2]).toEqual({ state: 'opening', message: expect.stringContaining('caiu') })
    internet.close()
    await work
  })

  it('troca o túnel que continua de pé mas parou de responder', async () => {
    const isReachable = vi.fn(async () => false)
    const internet = openWith(`console.error('${ADDRESS} Registered tunnel connection'); setInterval(() => {}, 1000)`, { isReachable, checkEvery: 20, retries: [10] })
    const work = internet.open()
    await vi.waitFor(() => expect(changes.filter(({ state }) => state === 'open').length).toBeGreaterThan(1), 5000)
    expect(isReachable.mock.calls.length).toBeGreaterThanOrEqual(3)
    internet.close()
    await work
    expect(lastState()).toBe('closed')
  })
})
