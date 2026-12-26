import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { InternetStatus } from '../protocol/internet.ts'
import { superviseServer } from './supervisor.ts'

let folder: string
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'vtt-vigia-')) })
afterEach(() => { rmSync(folder, { recursive: true, force: true }) })

function supervise(script: string) {
  const program = join(folder, 'servidor.cjs')
  writeFileSync(program, script)
  const status: InternetStatus = { state: 'open', address: 'https://mesa.trycloudflare.com' }
  const internet = { status: () => status, open: vi.fn(async () => {}), close: vi.fn() }
  const onEnd = vi.fn()
  return { internet, onEnd, server: superviseServer({ program, openInternet: () => internet, onEnd }) }
}

it('religa o servidor que caiu sem fechar o link', async () => {
  const { internet, onEnd, server } = supervise(`
    process.on('message', ({ internet }) => { if (internet.state === 'open') process.send({ internet: 'open' }) })
    process.once('disconnect', () => process.exit(0))
    process.send({ internet: 'status' })
  `)
  await vi.waitFor(() => expect(internet.open).toHaveBeenCalledTimes(1), 5000)
  const first = server.process()!
  first.kill('SIGKILL')
  await vi.waitFor(() => expect(internet.open).toHaveBeenCalledTimes(2), 5000)
  expect(server.process()!.pid).not.toBe(first.pid)
  expect(internet.close).not.toHaveBeenCalled()
  server.stop()
  await vi.waitFor(() => expect(onEnd).toHaveBeenCalledWith(0), 5000)
  expect(internet.close).toHaveBeenCalled()
})

it('abre o link sozinho só quando a mesa pede', async () => {
  const open = vi.fn(async () => {})
  const internet = { status: () => ({ state: 'closed' }) satisfies InternetStatus, open, close: vi.fn() }
  const onEnd = vi.fn()
  const program = join(folder, 'servidor.cjs')
  writeFileSync(program, "process.once('disconnect', () => process.exit(0))")
  const server = superviseServer({ program, openInternet: () => internet, onEnd, opensInternet: true })
  expect(open).toHaveBeenCalledTimes(1)
  server.stop()
  await vi.waitFor(() => expect(onEnd).toHaveBeenCalled(), 5000)
})

it('não insiste quando o servidor diz que não pode abrir', async () => {
  const { onEnd } = supervise('process.exit(2)')
  await vi.waitFor(() => expect(onEnd).toHaveBeenCalledWith(2), 5000)
})
